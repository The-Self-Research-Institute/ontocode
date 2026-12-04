package self.research.ontology.swrl.builtin;

import org.semanticweb.owlapi.model.OWLDatatype;
import org.semanticweb.owlapi.model.OWLLiteral;
import org.semanticweb.owlapi.vocab.XSDVocabulary;
import org.swrlapi.builtins.SWRLBuiltInBridge;
import org.swrlapi.builtins.arguments.SWRLBuiltInArgument;
import org.swrlapi.exceptions.SWRLBuiltInException;
import org.swrlapi.factory.SWRLBuiltInArgumentFactory;
import org.swrlapi.literal.XSDDate;
import org.swrlapi.literal.XSDDateTime;

import java.lang.reflect.Method;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

public class CorrectedTemporal extends org.swrlapi.builtins.temporal.SWRLBuiltInLibraryImpl {

    @Override
    public boolean invokeBuiltInMethod(Method method, SWRLBuiltInBridge bridge, String ruleName, String prefix,
            String builtInMethodName, int phase, boolean isInConsequent, List<SWRLBuiltInArgument> arguments) throws SWRLBuiltInException {
        SWRLBuiltInArgumentFactory factory = bridge.getSWRLAPIOWLDataFactory().getSWRLBuiltInArgumentFactory();
        List<SWRLBuiltInArgument> copy = new ArrayList<>(arguments);
        boolean[] rewritten = new boolean[copy.size()];
        boolean any = false;
        for (int i = 0; i < copy.size(); i++) {
            rewritten[i] = dropZone(i, copy, factory);
            any |= rewritten[i];
        }
        if (!any) {
            return super.invokeBuiltInMethod(method, bridge, ruleName, prefix, builtInMethodName, phase, isInConsequent, arguments);
        }
        boolean result = super.invokeBuiltInMethod(method, bridge, ruleName, prefix, builtInMethodName, phase, isInConsequent, copy);
        for (int i = 0; i < copy.size(); i++) {
            if (!rewritten[i] && copy.get(i) != arguments.get(i)) {
                arguments.set(i, copy.get(i));
            }
        }
        return result;
    }

    private boolean dropZone(int i, List<SWRLBuiltInArgument> a, SWRLBuiltInArgumentFactory factory) throws SWRLBuiltInException {
        if (isUnboundArgument(i, a) || !isArgumentALiteral(i, a)) {
            return false;
        }
        OWLLiteral literal = getArgumentAsAnOWLLiteral(i, a);
        OWLDatatype type = literal.getDatatype();
        boolean dateTime = type.getIRI().equals(XSDVocabulary.DATE_TIME.getIRI());
        boolean date = type.getIRI().equals(XSDVocabulary.DATE.getIRI());
        if (!dateTime && !date && !type.isString() && !type.isRDFPlainLiteral()) {
            return false;
        }
        String text = literal.getLiteral().trim();
        try {
            if (text.indexOf('T') >= 0) {
                XsdValues.DateTime value = XsdValues.parseDateTime(text);
                if (value.zone() != null) {
                    a.set(i, factory.getLiteralBuiltInArgument(new XSDDateTime(utcText(value.utc()))));
                    return true;
                }
            } else {
                XsdValues.Date value = XsdValues.parseDate(text);
                if (value.zone() != null) {
                    a.set(i, factory.getLiteralBuiltInArgument(new XSDDate(XsdValues.formatDate(value.date()))));
                    return true;
                }
            }
        } catch (IllegalArgumentException e) {
            return false;
        }
        return false;
    }

    private static String utcText(LocalDateTime utc) {
        String text = XsdValues.formatDate(utc.toLocalDate()) + "T" + XsdValues.formatTime(utc.toLocalTime().withNano(0));
        return utc.getNano() == 0 ? text : text + String.format(Locale.ROOT, ".%03d", utc.getNano() / 1_000_000);
    }

    private boolean literalOperands(List<SWRLBuiltInArgument> a) throws SWRLBuiltInException {
        return a.size() == 4 && isArgumentALiteral(0, a) && isArgumentALiteral(1, a);
    }

    private ChronoUnit unit(String granularity) throws SWRLBuiltInException {
        String name = granularity.trim().toLowerCase(Locale.ROOT);
        if (name.endsWith("s")) {
            name = name.substring(0, name.length() - 1);
        }
        return switch (name) {
            case "year" -> ChronoUnit.YEARS;
            case "month" -> ChronoUnit.MONTHS;
            case "day" -> ChronoUnit.DAYS;
            case "hour" -> ChronoUnit.HOURS;
            case "minute" -> ChronoUnit.MINUTES;
            case "second" -> ChronoUnit.SECONDS;
            case "millisecond" -> ChronoUnit.MILLIS;
            default -> throw new SWRLBuiltInException("'" + granularity + "' is not a unit of time; use Years, Months, Days, Hours, Minutes, Seconds or Milliseconds");
        };
    }

    private int compare(List<SWRLBuiltInArgument> a) throws SWRLBuiltInException {
        checkForUnboundArguments(a);
        try {
            XsdValues.DateTime first = XsdValues.parseDateOrDateTime(getArgumentAsAnOWLLiteral(0, a).getLiteral());
            XsdValues.DateTime second = XsdValues.parseDateOrDateTime(getArgumentAsAnOWLLiteral(1, a).getLiteral());
            BigDecimal amount = getArgumentAsADecimal(2, a);
            long between = Math.abs(unit(getArgumentAsAString(3, a)).between(first.utc(), second.utc()));
            return BigDecimal.valueOf(between).compareTo(amount);
        } catch (IllegalArgumentException e) {
            throw new SWRLBuiltInException(e.getMessage());
        }
    }

    @Override
    public boolean durationLessThan(List<SWRLBuiltInArgument> a) throws SWRLBuiltInException {
        return literalOperands(a) ? compare(a) < 0 : super.durationLessThan(a);
    }

    @Override
    public boolean durationLessThanOrEqualTo(List<SWRLBuiltInArgument> a) throws SWRLBuiltInException {
        return literalOperands(a) ? compare(a) <= 0 : super.durationLessThanOrEqualTo(a);
    }

    @Override
    public boolean durationEqualTo(List<SWRLBuiltInArgument> a) throws SWRLBuiltInException {
        return literalOperands(a) ? compare(a) == 0 : super.durationEqualTo(a);
    }

    @Override
    public boolean durationGreaterThan(List<SWRLBuiltInArgument> a) throws SWRLBuiltInException {
        return literalOperands(a) ? compare(a) > 0 : super.durationGreaterThan(a);
    }

    @Override
    public boolean durationGreaterThanOrEqualTo(List<SWRLBuiltInArgument> a) throws SWRLBuiltInException {
        return literalOperands(a) ? compare(a) >= 0 : super.durationGreaterThanOrEqualTo(a);
    }

    @Override
    public boolean notDurationLessThan(List<SWRLBuiltInArgument> a) throws SWRLBuiltInException {
        return literalOperands(a) ? compare(a) >= 0 : super.notDurationLessThan(a);
    }

    @Override
    public boolean notDurationLessThanOrEqualTo(List<SWRLBuiltInArgument> a) throws SWRLBuiltInException {
        return literalOperands(a) ? compare(a) > 0 : super.notDurationLessThanOrEqualTo(a);
    }

    @Override
    public boolean notDurationEqualTo(List<SWRLBuiltInArgument> a) throws SWRLBuiltInException {
        return literalOperands(a) ? compare(a) != 0 : super.notDurationEqualTo(a);
    }

    @Override
    public boolean notDurationGreaterThan(List<SWRLBuiltInArgument> a) throws SWRLBuiltInException {
        return literalOperands(a) ? compare(a) <= 0 : super.notDurationGreaterThan(a);
    }

    @Override
    public boolean notDurationGreaterThanOrEqualTo(List<SWRLBuiltInArgument> a) throws SWRLBuiltInException {
        return literalOperands(a) ? compare(a) < 0 : super.notDurationGreaterThanOrEqualTo(a);
    }
}
