package self.research.ontology.common;

import org.semanticweb.HermiT.Configuration;
import org.semanticweb.HermiT.ReasonerFactory;
import org.semanticweb.owlapi.model.OWLClassExpression;
import org.semanticweb.owlapi.model.OWLDataFactory;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.OWLOntologyManager;
import org.semanticweb.owlapi.reasoner.OWLReasoner;

import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.lang.reflect.Proxy;
import java.util.Collection;
import java.util.List;
import java.util.stream.Stream;

public class HermitReasonerFactory extends ReasonerFactory {

    @Override
    protected OWLReasoner createHermiTOWLReasoner(Configuration configuration, OWLOntology ontology) {
        return super.createHermiTOWLReasoner(configuration, acceptingEmptyOperands(ontology));
    }

    private static OWLOntology acceptingEmptyOperands(OWLOntology ontology) {
        OWLOntologyManager manager = ontology.getOWLOntologyManager();
        OWLDataFactory factory = manager.getOWLDataFactory();
        OWLDataFactory tolerantFactory = view(OWLDataFactory.class, factory, (method, arguments) -> switch (method.getName()) {
            case "getOWLObjectUnionOf" -> factory.getOWLObjectUnionOf(operands(arguments[0], factory.getOWLNothing()));
            case "getOWLObjectIntersectionOf" ->
                    factory.getOWLObjectIntersectionOf(operands(arguments[0], factory.getOWLThing()));
            default -> method.invoke(factory, arguments);
        });
        OWLOntologyManager tolerantManager = view(OWLOntologyManager.class, manager, (method, arguments) ->
                "getOWLDataFactory".equals(method.getName()) ? tolerantFactory : method.invoke(manager, arguments));
        return view(OWLOntology.class, ontology, (method, arguments) ->
                "getOWLOntologyManager".equals(method.getName()) ? tolerantManager : method.invoke(ontology, arguments));
    }

    @SuppressWarnings("unchecked")
    private static Collection<OWLClassExpression> operands(Object given, OWLClassExpression whenEmpty) {
        Collection<OWLClassExpression> operands = switch (given) {
            case Collection<?> collection -> (Collection<OWLClassExpression>) collection;
            case Stream<?> stream -> ((Stream<OWLClassExpression>) stream).toList();
            default -> List.of((OWLClassExpression[]) given);
        };
        return operands.isEmpty() ? List.of(whenEmpty) : operands;
    }

    private interface Call {
        Object to(Method method, Object[] arguments) throws ReflectiveOperationException;
    }

    private static <T> T view(Class<T> type, T target, Call call) {
        return type.cast(Proxy.newProxyInstance(target.getClass().getClassLoader(), new Class<?>[] {type},
                (proxy, method, arguments) -> {
                    try {
                        return call.to(method, arguments);
                    } catch (InvocationTargetException e) {
                        throw e.getCause();
                    }
                }));
    }
}
