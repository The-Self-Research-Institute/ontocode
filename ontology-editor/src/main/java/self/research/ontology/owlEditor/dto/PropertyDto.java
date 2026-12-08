package self.research.ontology.owlEditor.dto;

import java.util.List;
import java.util.Map;

public class PropertyDto {
    private String id;
    private String iri;
    private String label;
    private String description;
    private String type;
    private Map<String, List<String>> annotations;
    private List<Map<String, String>> annotationLiterals;
    private List<String> domains;
    private List<String> ranges;
    private List<String> characteristics;
    private List<String> superProperties;
    private List<String> subProperties;
    private List<String> inverseProperties;
    private List<String> disjointProperties;
    private List<String> equivalentProperties;
    private List<String> propertyChains;
    private List<OntologyDto.ClassExpressionDto> domainExpressions;
    private List<OntologyDto.ClassExpressionDto> rangeExpressions;
    private List<PropertyDto> children;  // NEW - for tree structure

    public List<OntologyDto.ClassExpressionDto> getDomainExpressions() {
        return domainExpressions;
    }

    public void setDomainExpressions(List<OntologyDto.ClassExpressionDto> domainExpressions) {
        this.domainExpressions = domainExpressions;
    }

    public List<OntologyDto.ClassExpressionDto> getRangeExpressions() {
        return rangeExpressions;
    }

    public void setRangeExpressions(List<OntologyDto.ClassExpressionDto> rangeExpressions) {
        this.rangeExpressions = rangeExpressions;
    }

    // Getters and Setters
    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getIri() {
        return iri;
    }

    public void setIri(String iri) {
        this.iri = iri;
    }

    public String getLabel() {
        return label;
    }

    public void setLabel(String label) {
        this.label = label;
    }

    public String getDescription() {
        return description;
    }

    public void setDescription(String description) {
        this.description = description;
    }

    public String getType() {
        return type;
    }

    public void setType(String type) {
        this.type = type;
    }

    public Map<String, List<String>> getAnnotations() {
        return annotations;
    }

    public void setAnnotations(Map<String, List<String>> annotations) {
        this.annotations = annotations;
    }

    public List<Map<String, String>> getAnnotationLiterals() {
        return annotationLiterals;
    }

    public void setAnnotationLiterals(List<Map<String, String>> annotationLiterals) {
        this.annotationLiterals = annotationLiterals;
    }

    public List<String> getDomains() {
        return domains;
    }

    public void setDomains(List<String> domains) {
        this.domains = domains;
    }

    public List<String> getRanges() {
        return ranges;
    }

    public void setRanges(List<String> ranges) {
        this.ranges = ranges;
    }

    public List<String> getCharacteristics() {
        return characteristics;
    }

    public void setCharacteristics(List<String> characteristics) {
        this.characteristics = characteristics;
    }

    public List<String> getSuperProperties() {
        return superProperties;
    }

    public void setSuperProperties(List<String> superProperties) {
        this.superProperties = superProperties;
    }

    public List<String> getSubProperties() {
        return subProperties;
    }

    public void setSubProperties(List<String> subProperties) {
        this.subProperties = subProperties;
    }

    public List<String> getInverseProperties() {
        return inverseProperties;
    }

    public void setInverseProperties(List<String> inverseProperties) {
        this.inverseProperties = inverseProperties;
    }

    public List<String> getDisjointProperties() {
        return disjointProperties;
    }

    public void setDisjointProperties(List<String> disjointProperties) {
        this.disjointProperties = disjointProperties;
    }

    public List<String> getEquivalentProperties() {
        return equivalentProperties;
    }

    public void setEquivalentProperties(List<String> equivalentProperties) {
        this.equivalentProperties = equivalentProperties;
    }

    public List<String> getPropertyChains() {
        return propertyChains;
    }

    public void setPropertyChains(List<String> propertyChains) {
        this.propertyChains = propertyChains;
    }

    public List<PropertyDto> getChildren() {
        return children;
    }

    public void setChildren(List<PropertyDto> children) {
        this.children = children;
    }
}