package self.research.ontology.owlEditor.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class CitationRepositioner {

    private static final Pattern XML_OPEN_TAG = Pattern.compile("^\\s*<([\\w:.-]+)[\\s>]");

    private static final Logger log = LoggerFactory.getLogger(CitationRepositioner.class);
    private static final Pattern CITATION_IRI = Pattern.compile("<(urn:citation:[^<>]++)>");
    private static final Pattern CITATION_ABOUT = Pattern.compile("rdf:about=\"(urn:citation:[^\"]++)\"");
    private static final Pattern CITATION_IRI_ATTRIBUTE = Pattern.compile("IRI=\"(urn:citation:[^\"]++)\"");

    public String repositionCitations(String content, Map<String, String> citationMappings, String format) {
        if (citationMappings.isEmpty()) {
            log.debug("No citation mappings to reposition");
            return content;
        }
        if ("trig".equalsIgnoreCase(format)) {
            return content;
        }

        log.info("Repositioning {} citations for format: {}", citationMappings.size(), format);
        log.debug("Citation mappings: {}", citationMappings);
        
        String[] lines = content.split("\n", -1);
        List<String> outputLines = new ArrayList<>();
        Map<String, List<String>> citationBlocks = new HashMap<>();
        
        int i = 0;
        while (i < lines.length) {
            String line = lines[i];
            String citationUrn = extractCitationUrn(line, format);
            
            if (citationUrn != null) {
                List<String> block = extractCitationBlock(lines, i, format);
                citationBlocks.put(citationUrn, block);
                i += block.size();
                log.debug("Extracted citation block for: {} ({} lines, starting at line {})", 
                         citationUrn, block.size(), i - block.size());
            } else {
                outputLines.add(line);
                i++;
            }
        }
        
        log.info("Extracted {} citation blocks, {} non-citation lines remain", 
                 citationBlocks.size(), outputLines.size());
        
        Map<Integer, List<String>> citationsToInsertAfterLine = new HashMap<>();
        Map<String, Boolean> insertedCitations = new HashMap<>();
        
        for (Map.Entry<String, String> mapping : citationMappings.entrySet()) {
            String citationUrn = mapping.getKey();
            String entityUri = mapping.getValue();
            
            log.debug("Searching for entity '{}' for citation '{}'", entityUri, citationUrn);
            
            if (!citationBlocks.containsKey(citationUrn)) {
                log.warn("Citation block not found for: {}", citationUrn);
                continue;
            }
            
            EntityPatterns entityPatterns = EntityPatterns.of(entityUri, extractLocalName(entityUri));
            boolean found = false;
            for (int lineIdx = 0; lineIdx < outputLines.size(); lineIdx++) {
                String line = outputLines.get(lineIdx);
                
                if (lineContainsEntity(line, entityUri, entityPatterns)) {
                    int entityEndLine = findEntityEndLine(outputLines, lineIdx, format);
                    
                    log.info("Found entity '{}' at line {}, ends at line {}", 
                            entityUri, lineIdx, entityEndLine);
                    
                    citationsToInsertAfterLine
                        .computeIfAbsent(entityEndLine, k -> new ArrayList<>())
                        .add(citationUrn);
                    
                    insertedCitations.put(citationUrn, true);
                    found = true;
                    
                    log.debug("Scheduled citation {} to be inserted after line {} (entity: {})", 
                             citationUrn, entityEndLine, entityUri);
                    break;
                }
            }
            
            if (!found) {
                log.warn("Entity '{}' not found in content for citation '{}' - will append at end", 
                        entityUri, citationUrn);
            }
        }
        
        log.info("Scheduled {} citations at {} different positions", 
                 insertedCitations.size(), citationsToInsertAfterLine.size());
        
        List<String> result = new ArrayList<>();
        for (i = 0; i < outputLines.size(); i++) {
            result.add(outputLines.get(i));
            
            if (citationsToInsertAfterLine.containsKey(i)) {
                List<String> citationsToInsert = citationsToInsertAfterLine.get(i);
                
                for (String citationUrn : citationsToInsert) {
                    if (citationBlocks.containsKey(citationUrn)) {
                        List<String> citationBlock = citationBlocks.get(citationUrn);
                        
                        result.add("");
                        
                        result.addAll(citationBlock);
                        
                        log.debug("Inserted citation {} after line {} ({} total lines now)", 
                                 citationUrn, i, result.size());
                    }
                }
                
                result.add("");
            }
        }
        
        int appendedCount = 0;
        for (Map.Entry<String, String> mapping : citationMappings.entrySet()) {
            String citationUrn = mapping.getKey();
            if (!insertedCitations.getOrDefault(citationUrn, false) && citationBlocks.containsKey(citationUrn)) {
                log.warn("Could not find entity for citation {}, appending at end", citationUrn);
                result.add("");
                result.add("# Citation appended (entity not found: " + mapping.getValue() + ")");
                result.addAll(citationBlocks.get(citationUrn));
                appendedCount++;
            }
        }
        
        log.info("Repositioning complete: {} citations inserted near entities, {} appended at end, total {} lines", 
                 insertedCitations.size() - appendedCount, appendedCount, result.size());
        
        return String.join("\n", result);
    }

    String extractCitationUrn(String line, String format) {
        if (!line.contains("urn:citation:")) {
            return null;
        }
        String urn = CitationPositions.lastGroup(CITATION_IRI, line);
        if (urn == null) {
            urn = CitationPositions.lastGroup(CITATION_ABOUT, line);
        }
        if (urn == null) {
            urn = CitationPositions.lastGroup(CITATION_IRI_ATTRIBUTE, line);
        }
        return urn;
    }

    private List<String> extractCitationBlock(String[] lines, int startIndex, String format) {
        List<String> block = new ArrayList<>();
        
        if ("turtle".equalsIgnoreCase(format) || "ttl".equalsIgnoreCase(format)) {
            for (int i = startIndex; i < lines.length; i++) {
                block.add(lines[i]);
                if (lines[i].trim().endsWith(".")) {
                    break;
                }
            }
        } else if ("ntriples".equalsIgnoreCase(format) || "nt".equalsIgnoreCase(format)) {
            String citationUrn = extractCitationUrn(lines[startIndex], format);
            for (int i = startIndex; i < lines.length; i++) {
                if (lines[i].contains(citationUrn)) {
                    block.add(lines[i]);
                } else if (!block.isEmpty()) {
                    break;
                }
            }
        } else if ("rdfxml".equalsIgnoreCase(format) || "owl".equalsIgnoreCase(format)) {
            int end = xmlElementEnd(Arrays.asList(lines), startIndex);
            block.addAll(Arrays.asList(lines).subList(startIndex, end + 1));
        } else {
            block.add(lines[startIndex]);
        }
        
        return block;
    }

    private record EntityPatterns(Pattern prefixed, Pattern local, String localName) {
        static EntityPatterns of(String entityUri, String localName) {
            Pattern prefixed = null;
            if (entityUri != null && entityUri.contains(":") && !entityUri.contains("://")) {
                prefixed = Pattern.compile("\\b" + Pattern.quote(entityUri) + "\\b");
            }
            Pattern local = null;
            if (localName != null && !localName.isEmpty()) {
                local = Pattern.compile("[:#]" + Pattern.quote(localName) + "\\b");
            }
            return new EntityPatterns(prefixed, local, localName);
        }
    }

    private boolean lineContainsEntity(String line, String entityUri, EntityPatterns patterns) {
        if (entityUri == null || entityUri.isEmpty()) {
            return false;
        }
        
        if (line.contains("<" + entityUri + ">")) {
            log.trace("Entity match (full URI in brackets): {}", entityUri);
            return true;
        }
        
        if (line.contains("\"" + entityUri + "\"")) {
            log.trace("Entity match (full URI in quotes): {}", entityUri);
            return true;
        }
        
        if (patterns.prefixed() != null && patterns.prefixed().matcher(line).find()) {
            log.trace("Entity match (prefixed name): {}", entityUri);
            return true;
        }
        
        String localName = patterns.localName();
        if (localName != null && !localName.isEmpty()) {
            if (patterns.local().matcher(line).find()) {
                log.trace("Entity match (local name after : or #): {}", localName);
                return true;
            }
            
            if (line.contains("rdf:about") || line.contains("rdf:ID") || line.contains("rdf:resource")) {
                if (line.contains(localName)) {
                    log.trace("Entity match (local name in RDF attribute): {}", localName);
                    return true;
                }
            }
            
            if (line.contains("IRI=") || line.contains("abbreviatedIRI=")) {
                if (line.contains(localName)) {
                    log.trace("Entity match (local name in IRI attribute): {}", localName);
                    return true;
                }
            }
        }
        
        return false;
    }
    
    private String extractLocalName(String entityUri) {
        if (entityUri == null || entityUri.isEmpty()) {
            return null;
        }
        
        if (entityUri.contains("#")) {
            return entityUri.substring(entityUri.lastIndexOf('#') + 1);
        }
        
        if (entityUri.contains("/") && !entityUri.endsWith("/")) {
            return entityUri.substring(entityUri.lastIndexOf('/') + 1);
        }
        
        if (entityUri.contains(":") && !entityUri.contains("://")) {
            return entityUri.substring(entityUri.lastIndexOf(':') + 1);
        }
        
        return entityUri;
    }

    private int findEntityEndLine(List<String> lines, int startIndex, String format) {
        if (format == null || format.isEmpty()) {
            return startIndex;
        }
        
        String formatLower = format.toLowerCase();
        
        if ("turtle".equals(formatLower) || "ttl".equals(formatLower)) {
            for (int i = startIndex; i < lines.size(); i++) {
                String trimmed = lines.get(i).trim();
                if (trimmed.endsWith(".") && !trimmed.endsWith("..")) {
                    log.trace("Entity ends at line {} (Turtle .)", i);
                    return i;
                }
            }
        } else if ("ntriples".equals(formatLower) || "nt".equals(formatLower)) {
            log.trace("Entity ends at line {} (N-Triples single line)", startIndex);
            return startIndex;
        } else if ("rdfxml".equals(formatLower) || "owl".equals(formatLower)) {
            return xmlElementEnd(lines, startIndex);
        } else if ("owlxml".equals(formatLower)) {
            for (int i = startIndex; i < lines.size(); i++) {
                if (lines.get(i).contains("</") || lines.get(i).trim().endsWith("/>")) {
                    log.trace("Entity ends at line {} (OWL/XML closing tag)", i);
                    return i;
                }
            }
        } else if ("manchester".equals(formatLower) || "manchestersyntax".equals(formatLower)) {
            for (int i = startIndex + 1; i < lines.size(); i++) {
                String trimmed = lines.get(i).trim();
                if (trimmed.isEmpty() || 
                    trimmed.startsWith("Class:") || 
                    trimmed.startsWith("Individual:") ||
                    trimmed.startsWith("ObjectProperty:") ||
                    trimmed.startsWith("DataProperty:")) {
                    log.trace("Entity ends at line {} (Manchester blank/keyword)", i - 1);
                    return i - 1;
                }
            }
        } else if ("functional".equals(formatLower) || "functionalsyntax".equals(formatLower)) {
            int depth = 0;
            for (int i = startIndex; i < lines.size(); i++) {
                String line = lines.get(i);
                depth += countOccurrences(line, "(") - countOccurrences(line, ")");
                if (depth == 0) {
                    log.trace("Entity ends at line {} (Functional closing paren)", i);
                    return i;
                }
            }
        }
        
        log.trace("Entity end not found, defaulting to startIndex {}", startIndex);
        return startIndex;
    }
    
    private static int xmlElementEnd(List<String> lines, int startIndex) {
        Matcher open = XML_OPEN_TAG.matcher(lines.get(startIndex));
        if (!open.find() || lines.get(startIndex).trim().endsWith("/>")) {
            return startIndex;
        }
        String name = open.group(1);
        Pattern sameOpen = Pattern.compile("<" + Pattern.quote(name) + "(?=[\\s>/])[^>]*?(/?)>");
        String closing = "</" + name + ">";
        int depth = 0;
        for (int i = startIndex; i < lines.size(); i++) {
            Matcher opens = sameOpen.matcher(lines.get(i));
            while (opens.find()) {
                if (opens.group(1).isEmpty()) {
                    depth++;
                }
            }
            int from = 0;
            while ((from = lines.get(i).indexOf(closing, from)) >= 0) {
                depth--;
                from += closing.length();
            }
            if (depth <= 0) {
                return i;
            }
        }
        return startIndex;
    }

    private int countOccurrences(String str, String substr) {
        int count = 0;
        int index = 0;
        while ((index = str.indexOf(substr, index)) != -1) {
            count++;
            index += substr.length();
        }
        return count;
    }
}
