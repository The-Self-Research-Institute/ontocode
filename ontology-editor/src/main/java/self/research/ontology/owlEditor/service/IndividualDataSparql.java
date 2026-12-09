package self.research.ontology.owlEditor.service;

final class IndividualDataSparql {

    private IndividualDataSparql() {
    }

    static String sameKind(String variable, String language, String datatype) {
        String lang = cleanLanguage(language);
        if (!lang.isEmpty()) {
            return " && LCASE(LANG(" + variable + ")) = \"" + lang + "\"";
        }
        if (datatype != null && !datatype.isBlank()) {
            return " && DATATYPE(" + variable + ") = " + datatypeTerm(datatype);
        }
        return "";
    }

    static String deleteData(String subject, String property, String quotedValue, String language, String datatype) {
        return "DELETE { <" + subject + "> <" + property + "> ?v } WHERE { <" + subject + "> <" + property
                + "> ?v . FILTER(isLiteral(?v) && STR(?v) = " + quotedValue + sameKind("?v", language, datatype) + ") }";
    }

    static String deleteNegativeData(String source, String property, String quotedValue, String language,
                                     String datatype) {
        return "DELETE { ?n ?x ?y } WHERE { ?n a owl:NegativePropertyAssertion ; owl:sourceIndividual <" + source
                + "> ; owl:assertionProperty <" + property + "> ; owl:targetValue ?value . FILTER(STR(?value) = "
                + quotedValue + sameKind("?value", language, datatype) + ") ?n ?x ?y }";
    }

    static String valueKey(String value, String language, String datatype) {
        String lang = cleanLanguage(language);
        if (!lang.isEmpty()) {
            return value + "@" + lang;
        }
        if (datatype != null && !datatype.isBlank() && !isPlainString(datatype)) {
            return value + "^^" + datatype;
        }
        return value;
    }

    private static boolean isPlainString(String datatype) {
        return "http://www.w3.org/2001/XMLSchema#string".equals(datatype) || "xsd:string".equals(datatype);
    }

    private static String cleanLanguage(String language) {
        return language == null ? "" : language.trim().toLowerCase().replaceAll("[^a-z0-9-]", "");
    }

    private static String datatypeTerm(String datatype) {
        String trimmed = datatype.trim();
        if (trimmed.startsWith("http")) {
            return "<" + trimmed.replaceAll("[<>\"\\s]", "") + ">";
        }
        return trimmed.replaceAll("[^A-Za-z0-9:_.-]", "");
    }
}
