package self.research.ontology.common.profile;

import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;

public final class TripleBudgetInputStream extends FilterInputStream {

    public static final class Exceeded extends RuntimeException {
        private final long limit;

        public Exceeded(long limit) {
            super("The ontology has more than " + limit + " triples");
            this.limit = limit;
        }

        public long limit() {
            return limit;
        }

        public static Exceeded in(Throwable error) {
            for (Throwable t = error; t != null; t = t.getCause()) {
                if (t instanceof Exceeded e) {
                    return e;
                }
            }
            return null;
        }
    }

    private final long limit;
    private long lines;

    public TripleBudgetInputStream(InputStream in, long limit) {
        super(in);
        this.limit = limit;
    }

    @Override
    public int read() throws IOException {
        int b = super.read();
        if (b == '\n') {
            count(1);
        }
        return b;
    }

    @Override
    public int read(byte[] buffer, int offset, int length) throws IOException {
        int n = super.read(buffer, offset, length);
        int found = 0;
        for (int i = offset; i < offset + n; i++) {
            if (buffer[i] == '\n') {
                found++;
            }
        }
        count(found);
        return n;
    }

    private void count(int found) {
        lines += found;
        if (limit > 0 && lines > limit) {
            throw new Exceeded(limit);
        }
    }
}
