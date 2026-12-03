package self.research.ontology.swrl.builtin;

import java.util.List;
import java.util.Set;
import java.util.concurrent.ThreadLocalRandom;

final class FormulaFunctions {

    private static final Set<String> NAMES = Set.of(
        "sin", "cos", "tan", "asin", "acos", "atan", "atan2", "sinh", "cosh", "tanh", "asinh", "acosh", "atanh",
        "log", "ln", "exp", "pow", "sqrt", "abs", "mod", "sum", "rand", "if", "binom", "round", "floor", "ceil");

    private FormulaFunctions() {
    }

    static boolean isFunction(String name) {
        return NAMES.contains(name);
    }

    static double call(String name, List<Double> args) {
        return switch (name) {
            case "sin" -> Math.sin(one(name, args));
            case "cos" -> Math.cos(one(name, args));
            case "tan" -> Math.tan(one(name, args));
            case "asin" -> Math.asin(one(name, args));
            case "acos" -> Math.acos(one(name, args));
            case "atan" -> Math.atan(one(name, args));
            case "sinh" -> Math.sinh(one(name, args));
            case "cosh" -> cosh(one(name, args));
            case "tanh" -> Math.tanh(one(name, args));
            case "asinh" -> asinh(one(name, args));
            case "acosh" -> acosh(one(name, args));
            case "atanh" -> atanh(one(name, args));
            case "log" -> Math.log10(one(name, args));
            case "ln" -> Math.log(one(name, args));
            case "exp" -> Math.exp(one(name, args));
            case "sqrt" -> Math.sqrt(one(name, args));
            case "abs" -> Math.abs(one(name, args));
            case "floor" -> Math.floor(one(name, args));
            case "ceil" -> Math.ceil(one(name, args));
            case "atan2" -> Math.atan2(arg(name, args, 2, 0), args.get(1));
            case "pow" -> Math.pow(arg(name, args, 2, 0), args.get(1));
            case "mod" -> arg(name, args, 2, 0) % args.get(1);
            case "if" -> arg(name, args, 3, 0) != 0 ? args.get(1) : args.get(2);
            case "binom" -> binom(arg(name, args, 2, 0), args.get(1));
            case "sum" -> sum(args);
            case "rand" -> rand(args);
            case "round" -> round(args);
            default -> throw new IllegalArgumentException("unknown function '" + name + "'");
        };
    }

    private static double one(String name, List<Double> args) {
        return arg(name, args, 1, 0);
    }

    private static double arg(String name, List<Double> args, int count, int index) {
        if (args.size() != count) {
            throw new IllegalArgumentException(name + " needs " + count + (count == 1 ? " value" : " values") + ", got " + args.size());
        }
        return args.get(index);
    }

    private static double cosh(double v) {
        return (Math.exp(v) + Math.exp(-v)) / 2;
    }

    private static double asinh(double v) {
        return Math.log(v + Math.sqrt(v * v + 1));
    }

    private static double acosh(double v) {
        return Math.log(v + Math.sqrt(v * v - 1));
    }

    private static double atanh(double v) {
        return 0.5 * Math.log((1 + v) / (1 - v));
    }

    private static double binom(double total, double chosen) {
        long n = (long) total;
        long k = (long) chosen;
        double result = 1;
        for (long i = 1; i <= k; i++) {
            result = result * (n - k + i) / i;
        }
        return result;
    }

    private static double sum(List<Double> args) {
        if (args.isEmpty()) {
            throw new IllegalArgumentException("sum needs at least 1 value");
        }
        double total = 0;
        for (double v : args) {
            total += v;
        }
        return total;
    }

    private static double rand(List<Double> args) {
        if (!args.isEmpty()) {
            throw new IllegalArgumentException("rand takes no values, got " + args.size());
        }
        return ThreadLocalRandom.current().nextDouble();
    }

    private static double round(List<Double> args) {
        if (args.size() == 1) {
            return Math.rint(args.get(0));
        }
        double scale = Math.pow(10, arg("round", args, 2, 1));
        return Math.rint(args.get(0) * scale) / scale;
    }
}
