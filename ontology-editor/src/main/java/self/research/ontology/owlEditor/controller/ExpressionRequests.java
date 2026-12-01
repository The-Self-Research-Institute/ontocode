package self.research.ontology.owlEditor.controller;

public final class ExpressionRequests {

    private ExpressionRequests() {
    }

    public static class ParseExpressionRequest {
        public String expression;
    }

    public static class AddGcaRequest {
        public String subClassExpression;
        public String superClassExpression;
    }

    public static class AddClassAxiomRequest {
        public String classIri;
        public String axiomType;
        public String expression;
    }

    public static class AddPropertyAxiomRequest {
        public String propertyIri;
        public String relationType;
        public String expression;
        public Boolean isDataProperty;
    }
}
