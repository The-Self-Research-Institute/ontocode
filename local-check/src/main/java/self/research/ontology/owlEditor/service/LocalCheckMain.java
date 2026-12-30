package self.research.ontology.owlEditor.service;

import self.research.ontology.owlEditor.util.RdfXmlDefaults;
import tools.jackson.databind.ObjectMapper;

import java.io.FileDescriptor;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayDeque;
import java.util.Arrays;
import java.util.Deque;
import java.util.List;

public final class LocalCheckMain {

    private static final ObjectMapper JSON = new ObjectMapper();

    private LocalCheckMain() {
    }

    public static void main(String[] args) throws Exception {
        PrintStream out = new PrintStream(new FileOutputStream(FileDescriptor.out), true, StandardCharsets.UTF_8);
        System.setOut(System.err);
        run(args, System.in, out);
        System.exit(0);
    }

    static void run(String[] args, InputStream in, PrintStream out) throws Exception {
        RdfXmlDefaults.apply();
        String command = args.length == 0 ? "" : args[0];
        String[] rest = args.length == 0 ? args : Arrays.copyOfRange(args, 1, args.length);
        switch (command) {
            case "check" -> check(rest, out);
            case "check-all" -> checkAll(Path.of(rest[0]), out);
            case "rules" -> LocalRulesCheck.run(Path.of(rest[0]), Arrays.asList(rest).subList(1, rest.length),
                    report -> print(out, report));
            case "compare" -> print(out, OntologyComparison.between(Path.of(rest[0]), Path.of(rest[1]), Path.of(rest[2])));
            case "edit" -> out.println(EditVerifier.verify(in.readAllBytes(), rest));
            default -> throw new IllegalArgumentException("Unknown command: " + command);
        }
    }

    private static void check(String[] args, PrintStream out) {
        LocalFileCheck.Request request = request(args);
        new LocalFileCheck(report -> print(out, report)).run(request);
    }

    private static void checkAll(Path list, PrintStream out) throws Exception {
        for (String file : Files.readAllLines(list)) {
            new LocalFileCheck(report -> print(out, report))
                    .run(new LocalFileCheck.Request(Path.of(file), Path.of(file), null, 0));
        }
    }

    private static LocalFileCheck.Request request(String[] args) {
        Deque<String> left = new ArrayDeque<>(List.of(args));
        Path file = null;
        Path original = null;
        Path older = null;
        int thoroughSeconds = 0;
        while (!left.isEmpty()) {
            String next = left.pop();
            switch (next) {
                case "--original" -> original = Path.of(left.pop());
                case "--older" -> older = Path.of(left.pop());
                case "--thorough-seconds" -> thoroughSeconds = Integer.parseInt(left.pop());
                default -> file = Path.of(next);
            }
        }
        if (file == null) throw new IllegalArgumentException("No file given");
        return new LocalFileCheck.Request(file, original == null ? file : original, older, thoroughSeconds);
    }

    private static void print(PrintStream out, Object report) {
        out.println(JSON.writeValueAsString(report));
    }
}
