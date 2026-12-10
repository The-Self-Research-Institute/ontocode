package self.research.ontology.swrl.builtin;

import ch.obermuhlner.math.big.BigDecimalMath;
import org.swrlapi.builtins.AbstractSWRLBuiltInLibrary;
import org.swrlapi.builtins.arguments.SWRLBuiltInArgument;
import org.swrlapi.exceptions.SWRLBuiltInException;

import java.math.BigDecimal;
import java.math.MathContext;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

public class CorrectedSwrlm extends AbstractSWRLBuiltInLibrary {

    private static final String PREFIX = "swrlm";
    private static final String NAMESPACE = "http://swrl.stanford.edu/ontologies/built-ins/3.4/swrlm.owl#";
    private static final MathContext PRECISION = new MathContext(100);

    public CorrectedSwrlm() {
        super(PREFIX, NAMESPACE, Set.of("sqrt", "eval", "log"));
    }

    @Override
    public void reset() {
    }

    public boolean sqrt(List<SWRLBuiltInArgument> a) throws SWRLBuiltInException {
        checkNumberOfArgumentsAtLeast(2, a.size());
        checkForUnboundNonFirstArguments(a);
        return decimalResult(a, sqrtValue(getArgumentAsADecimal(1, a)));
    }

    static BigDecimal sqrtValue(BigDecimal value) {
        return BigDecimalMath.sqrt(value, PRECISION);
    }

    public boolean log(List<SWRLBuiltInArgument> a) throws SWRLBuiltInException {
        if (a.size() != 3) {
            checkNumberOfArgumentsAtLeast(2, a.size());
            checkForUnboundNonFirstArguments(a);
            return decimalResult(a, BigDecimalMath.log10(getArgumentAsADecimal(1, a), PRECISION));
        }
        checkForUnboundNonFirstArguments(a);
        checkThatArgumentIsNumeric(1, a);
        checkThatArgumentIsNumeric(2, a);
        double x = number(1, a);
        double base = number(2, a);
        if (x <= 0 || base <= 0 || base == 1) {
            throw new SWRLBuiltInException("the logarithm needs a positive number and a positive base other than 1");
        }
        double result = base == 10 ? Math.log10(x) : Math.log(x) / Math.log(base);
        if (Math.abs(result - Math.rint(result)) < 1e-12) {
            result = Math.rint(result);
        }
        return processResultArgument(a, 0, result);
    }

    public boolean eval(List<SWRLBuiltInArgument> a) throws SWRLBuiltInException {
        checkNumberOfArgumentsAtLeast(2, a.size());
        checkForUnboundNonFirstArguments(a);
        String formula = getArgumentAsAString(1, a);
        Map<String, Double> variables = new HashMap<>();
        if (a.size() > 2) {
            checkForUnboundArguments(a.subList(2, a.size()), "2nd and subsequent arguments cannot be unbound");
            checkThatAllArgumentsAreBoundVariables(a.subList(2, a.size()), "2nd and subsequent arguments should be variables");
            for (int i = 2; i < a.size(); i++) {
                Optional<String> name = a.get(i).getBoundVariableName();
                if (name.isPresent()) {
                    variables.put(name.get(), number(i, a));
                }
            }
        }
        double value;
        try {
            value = FormulaEvaluator.evaluate(formula, variables);
        } catch (IllegalArgumentException e) {
            throw new SWRLBuiltInException("the formula is not valid: " + e.getMessage());
        }
        return processResultArgument(a, 0, value);
    }

    private boolean decimalResult(List<SWRLBuiltInArgument> a, BigDecimal result) throws SWRLBuiltInException {
        if (isUnboundArgument(0, a)) {
            a.get(0).asVariable().setBuiltInResult(createLiteralBuiltInArgument(result));
            return true;
        }
        return BoundDecimalMatch.matches(getArgumentAsADecimal(0, a), result);
    }

    private double number(int i, List<SWRLBuiltInArgument> a) throws SWRLBuiltInException {
        checkThatArgumentIsNumeric(i, a);
        return Double.parseDouble(getArgumentAsAnOWLLiteral(i, a).getLiteral().trim());
    }
}
