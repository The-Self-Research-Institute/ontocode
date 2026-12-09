package self.research.ontology.swrl.builtin;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

import java.util.Map;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

@DisplayName("swrlm:eval formulas give the same answers jep 2.4.2 gave")
class FormulaEvaluatorTest {

    private static final Map<String, Double> VARS = Map.of("x", 3.0, "y", 0.5, "v", -2.0);

    private static Arguments gives(String formula, double expected) {
        return Arguments.of(formula, expected);
    }

    private static Arguments fails(String formula) {
        return Arguments.of(formula);
    }

    static Stream<Arguments> answers() {
        return Stream.of(
            gives("x+y", 3.5),
            gives("x-y", 2.5),
            gives("x*y", 1.5),
            gives("x/y", 6.0),
            gives("7/2", 3.5),
            gives("x/0", Double.POSITIVE_INFINITY),
            gives("0/0", Double.NaN),
            gives("-x", -3.0),
            gives("+x", 3.0),
            gives("x%2", 1.0),
            gives("7%3", 1.0),
            gives("-7%3", -1.0),
            gives("7.5%2", 1.5),
            gives("x^2", 9.0),
            gives("x^-1", 0.3333333333333333),
            gives("2^3^2", 512.0),
            gives("-2^2", -4.0),
            gives("(-2)^2", 4.0),
            gives("2^0.5", 1.4142135623730951),
            gives("-x^2", -9.0),
            gives("v^2", 4.0),
            gives("v^0.5", Double.NaN),
            gives("2x", 6.0),
            gives("2(x+1)", 8.0),
            gives("(x)(y)", 1.5),
            gives("x y", 1.5),
            gives("2 x", 6.0),
            gives("2pi", 6.283185307179586),
            gives("3(2)", 6.0),
            gives("2sqrt(x)", 3.4641016151377544),
            gives("x(2)", 6.0),
            gives("1e3", 1000.0),
            gives("1.5e-3", 0.0015),
            gives(".5", 0.5),
            gives("5.", 5.0),
            gives("sin(1)", 0.8414709848078965),
            gives("cos(1)", 0.5403023058681398),
            gives("tan(1)", 1.5574077246549023),
            gives("asin(0.5)", 0.5235987755982989),
            gives("acos(0.5)", 1.0471975511965979),
            gives("atan(1)", 0.7853981633974483),
            gives("atan2(1,2)", 0.4636476090008061),
            gives("sinh(1)", 1.1752011936438014),
            gives("cosh(1)", 1.5430806348152437),
            gives("tanh(1)", 0.7615941559557649),
            gives("asinh(1)", 0.8813735870195429),
            gives("acosh(2)", 1.3169578969248166),
            gives("atanh(0.5)", 0.5493061443340549),
            gives("log(100)", 2.0),
            gives("ln(e)", 1.0),
            gives("exp(1)", 2.718281828459045),
            gives("pow(2,10)", 1024.0),
            gives("sqrt(x)", 1.7320508075688772),
            gives("sqrt(-1)", Double.NaN),
            gives("abs(v)", 2.0),
            gives("mod(7,3)", 1.0),
            gives("mod(-7,3)", -1.0),
            gives("sum(1,2,3)", 6.0),
            gives("if(x>2,1,2)", 1.0),
            gives("if(0,1,2)", 2.0),
            gives("binom(5,2)", 10.0),
            gives("round(2.5)", 2.0),
            gives("round(-2.5)", -2.0),
            gives("round(3.14159,2)", 3.14),
            gives("floor(-1.5)", -2.0),
            gives("ceil(-1.5)", -1.0),
            gives("log(0)", Double.NEGATIVE_INFINITY),
            gives("ln(0)", Double.NEGATIVE_INFINITY),
            gives("ln(-1)", Double.NaN),
            gives("pi", 3.141592653589793),
            gives("e", 2.718281828459045),
            gives("2*pi", 6.283185307179586),
            gives("e^2", 7.3890560989306495),
            gives("x>2", 1.0),
            gives("x<2", 0.0),
            gives("x>=3", 1.0),
            gives("x<=2", 0.0),
            gives("x==3", 1.0),
            gives("x!=3", 0.0),
            gives("1==1.0", 1.0),
            gives("x>2 && y<1", 1.0),
            gives("0||0", 0.0),
            gives("!0", 1.0),
            gives("!x", 0.0),
            gives("x>2 || 0", 1.0),
            gives(" x + y ", 3.5),
            gives("x\t+y", 3.5),
            gives("v*2+1", -3.0),
            gives("sqrt(v)", Double.NaN),
            gives("2x^2", 18.0),
            gives("x/2y", 0.75),
            gives("-2x", -6.0),
            gives("sum(1,2)", 3.0),
            gives("sum(1,2,3,4)", 10.0),
            gives("x^2y", 4.5),
            gives("2^-2", 0.25),
            gives("1-1-1", -1.0),
            gives("x==3 && !(y>1)", 1.0));
    }

    static Stream<Arguments> rejected() {
        return Stream.of(
            fails(""),
            fails("x+"),
            fails("(x"),
            fails("foo(1)"),
            fails("z+1"),
            fails("sqrt()"),
            fails("sqrt(1,2)"),
            fails("1/"),
            fails("str(1)"),
            fails("\"a\""),
            fails("\"a\"+1"),
            fails("rand(1)"),
            fails("if(1,2)"));
    }

    @ParameterizedTest(name = "{0} = {1}")
    @MethodSource("answers")
    void givesTheSameAnswerAsJep(String formula, double expected) {
        assertEquals(expected, FormulaEvaluator.evaluate(formula, VARS), 0.0);
    }

    @ParameterizedTest(name = "{0} is rejected")
    @MethodSource("rejected")
    void rejectsWhatJepRejected(String formula) {
        assertThrows(IllegalArgumentException.class, () -> FormulaEvaluator.evaluate(formula, VARS));
    }

    @Test
    void randIsANumberFromZeroUpToOne() {
        double r = FormulaEvaluator.evaluate("rand()", VARS);
        assertTrue(r >= 0 && r < 1);
    }

    @Test
    void aRuleVariableNamedLikeAConstantOrFunctionIsUsedInsteadOfFailing() {
        Map<String, Double> vars = Map.of("e", 2.0, "pi", 10.0, "log", 5.0);
        assertEquals(6.0, FormulaEvaluator.evaluate("e*3", vars), 0.0);
        assertEquals(11.0, FormulaEvaluator.evaluate("pi+1", vars), 0.0);
        assertEquals(10.0, FormulaEvaluator.evaluate("log*2", vars), 0.0);
        assertEquals(2.0, FormulaEvaluator.evaluate("log(100)", vars), 0.0);
        assertEquals(4.0, FormulaEvaluator.evaluate("2e", vars), 0.0);
    }

    @Test
    void theMessageNamesTheUnknownVariable() {
        IllegalArgumentException e = assertThrows(IllegalArgumentException.class, () -> FormulaEvaluator.evaluate("x*2+q", VARS));
        assertTrue(e.getMessage().contains("'q'"), e.getMessage());
    }

    @Test
    void aVeryLongFormulaIsRefusedWithAMessage() {
        String formula = "1" + "+1".repeat(50_000);
        IllegalArgumentException e = assertThrows(IllegalArgumentException.class, () -> FormulaEvaluator.evaluate(formula, VARS));
        assertTrue(e.getMessage().contains("longer than"), e.getMessage());
    }

    @Test
    void deepBracketsAreRefusedWithAMessage() {
        String formula = "(".repeat(500) + "1" + ")".repeat(500);
        IllegalArgumentException e = assertThrows(IllegalArgumentException.class, () -> FormulaEvaluator.evaluate(formula, VARS));
        assertTrue(e.getMessage().contains("nested"), e.getMessage());
    }

    @Test
    void deepUnaryMinusIsRefusedWithAMessage() {
        String formula = "-".repeat(1_900) + "1";
        IllegalArgumentException e = assertThrows(IllegalArgumentException.class, () -> FormulaEvaluator.evaluate(formula, VARS));
        assertTrue(e.getMessage().contains("nested"), e.getMessage());
    }

    @Test
    void sixtyFourLevelsOfBracketsStillWork() {
        String formula = "(".repeat(64) + "1" + ")".repeat(64);
        assertEquals(1.0, FormulaEvaluator.evaluate(formula, VARS), 0.0);
    }
}
