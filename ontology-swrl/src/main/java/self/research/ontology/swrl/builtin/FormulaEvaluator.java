package self.research.ontology.swrl.builtin;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

public final class FormulaEvaluator {

    static final int MAX_LENGTH = 2000;
    static final int MAX_DEPTH = 64;

    private final String text;
    private final Map<String, Double> names;
    private int pos;
    private int depth;

    private FormulaEvaluator(String text, Map<String, Double> variables) {
        this.text = text;
        this.names = new HashMap<>();
        names.put("pi", Math.PI);
        names.put("e", Math.E);
        names.putAll(variables);
    }

    public static double evaluate(String formula, Map<String, Double> variables) {
        if (formula == null || formula.isBlank()) {
            throw new IllegalArgumentException("the formula is empty");
        }
        if (formula.length() > MAX_LENGTH) {
            throw new IllegalArgumentException("the formula is longer than " + MAX_LENGTH + " characters");
        }
        FormulaEvaluator evaluator = new FormulaEvaluator(formula, variables);
        double value = evaluator.or();
        evaluator.skipSpaces();
        if (evaluator.pos < formula.length()) {
            throw evaluator.error("unexpected '" + formula.charAt(evaluator.pos) + "'");
        }
        return value;
    }

    private double or() {
        double value = and();
        while (take("||")) {
            double right = and();
            value = truth(value != 0 || right != 0);
        }
        return value;
    }

    private double and() {
        double value = equality();
        while (take("&&")) {
            double right = equality();
            value = truth(value != 0 && right != 0);
        }
        return value;
    }

    private double equality() {
        double value = relational();
        while (true) {
            if (take("==")) {
                value = truth(value == relational());
            } else if (take("!=")) {
                value = truth(value != relational());
            } else {
                return value;
            }
        }
    }

    private double relational() {
        double value = additive();
        while (true) {
            if (take("<=")) {
                value = truth(value <= additive());
            } else if (take(">=")) {
                value = truth(value >= additive());
            } else if (take("<")) {
                value = truth(value < additive());
            } else if (take(">")) {
                value = truth(value > additive());
            } else {
                return value;
            }
        }
    }

    private double additive() {
        double value = multiplicative();
        while (true) {
            if (take("+")) {
                value += multiplicative();
            } else if (take("-")) {
                value -= multiplicative();
            } else {
                return value;
            }
        }
    }

    private double multiplicative() {
        double value = unary();
        while (true) {
            if (take("*")) {
                value *= unary();
            } else if (take("/")) {
                value /= unary();
            } else if (take("%")) {
                value %= unary();
            } else if (startsOperand()) {
                value *= power();
            } else {
                return value;
            }
        }
    }

    private double unary() {
        skipSpaces();
        if (at('+') || at('-') || (at('!') && !at(1, '='))) {
            char sign = text.charAt(pos++);
            enter();
            double operand = unary();
            depth--;
            if (sign == '-') {
                return -operand;
            }
            return sign == '!' ? truth(operand == 0) : operand;
        }
        return power();
    }

    private double power() {
        double base = operand();
        if (take("^")) {
            return Math.pow(base, unary());
        }
        return base;
    }

    private double operand() {
        skipSpaces();
        if (pos >= text.length()) {
            throw error("the formula ends too early");
        }
        char c = text.charAt(pos);
        if (c == '(') {
            pos++;
            enter();
            double value = or();
            expect(')');
            depth--;
            return value;
        }
        if (Character.isDigit(c) || c == '.') {
            return number();
        }
        if (Character.isLetter(c) || c == '_') {
            return name();
        }
        throw error("unexpected '" + c + "'");
    }

    private double number() {
        int start = pos;
        while (pos < text.length() && (Character.isDigit(text.charAt(pos)) || text.charAt(pos) == '.')) {
            pos++;
        }
        if (pos < text.length() && (text.charAt(pos) == 'e' || text.charAt(pos) == 'E')) {
            int next = pos + 1;
            if (next < text.length() && (text.charAt(next) == '+' || text.charAt(next) == '-')) {
                next++;
            }
            if (next < text.length() && Character.isDigit(text.charAt(next))) {
                pos = next;
                while (pos < text.length() && Character.isDigit(text.charAt(pos))) {
                    pos++;
                }
            }
        }
        String literal = text.substring(start, pos);
        try {
            return Double.parseDouble(literal);
        } catch (NumberFormatException e) {
            throw error("'" + literal + "' is not a number");
        }
    }

    private double name() {
        int start = pos;
        while (pos < text.length() && (Character.isLetterOrDigit(text.charAt(pos)) || text.charAt(pos) == '_')) {
            pos++;
        }
        String id = text.substring(start, pos);
        skipSpaces();
        if (at('(') && FormulaFunctions.isFunction(id)) {
            pos++;
            enter();
            List<Double> args = new ArrayList<>();
            if (!take(")")) {
                do {
                    args.add(or());
                } while (take(","));
                expect(')');
            }
            depth--;
            return FormulaFunctions.call(id, args);
        }
        Double value = names.get(id);
        if (value == null) {
            throw error("unknown name '" + id + "'");
        }
        return value;
    }

    private boolean startsOperand() {
        skipSpaces();
        if (pos >= text.length()) {
            return false;
        }
        char c = text.charAt(pos);
        return c == '(' || c == '.' || c == '_' || Character.isLetterOrDigit(c);
    }

    private boolean take(String symbol) {
        skipSpaces();
        if (!text.startsWith(symbol, pos)) {
            return false;
        }
        if ((symbol.equals("<") || symbol.equals(">")) && at(1, '=')) {
            return false;
        }
        pos += symbol.length();
        return true;
    }

    private void expect(char c) {
        skipSpaces();
        if (!at(c)) {
            throw error("expected '" + c + "'");
        }
        pos++;
    }

    private void enter() {
        if (++depth > MAX_DEPTH) {
            throw error("the formula is nested more than " + MAX_DEPTH + " levels deep");
        }
    }

    private boolean at(char c) {
        return pos < text.length() && text.charAt(pos) == c;
    }

    private boolean at(int offset, char c) {
        return pos + offset < text.length() && text.charAt(pos + offset) == c;
    }

    private void skipSpaces() {
        while (pos < text.length() && Character.isWhitespace(text.charAt(pos))) {
            pos++;
        }
    }

    private IllegalArgumentException error(String message) {
        return new IllegalArgumentException(message + " at position " + (pos + 1));
    }

    private static double truth(boolean value) {
        return value ? 1.0 : 0.0;
    }
}
