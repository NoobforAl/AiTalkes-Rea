// Ghidra headless post-script used by `make info|strings|functions|disasm|decompile|cfg|xrefs|search`.
// Not meant to be run by hand: scripts/ghidra.mjs starts analyzeHeadless and passes the arguments.
//
//   ReaDump.java <out-file> <mode> [argument]
//
//   info                    format, language, image base, entry point, sections, function counts
//   strings   [a,b,c]       defined strings (optionally only those containing a, b or c)
//   functions [a,b,c|top:N] functions (optionally filtered by name / address, or the N largest)
//   disasm    <fn>          instruction listing of one function (name or 0xADDRESS)
//   decompile <fn>          Ghidra decompiler output (C) for one function
//   cfg       <fn>          basic blocks of one function as JSON (used by scripts/record.mjs)
//   xrefs     <addr|fn>     every reference to an address or function
//   search    <hex>         byte pattern search over initialized memory, e.g. 4883ec28
//
// The result goes to <out-file>; the Ghidra log on stdout is noise.
//@category REA

import ghidra.app.decompiler.DecompInterface;
import ghidra.app.decompiler.DecompileResults;
import ghidra.app.script.GhidraScript;
import ghidra.program.model.address.Address;
import ghidra.program.model.address.AddressSet;
import ghidra.program.model.block.BasicBlockModel;
import ghidra.program.model.block.CodeBlock;
import ghidra.program.model.block.CodeBlockIterator;
import ghidra.program.model.block.CodeBlockReference;
import ghidra.program.model.block.CodeBlockReferenceIterator;
import ghidra.program.model.data.StringDataInstance;
import ghidra.program.model.listing.Data;
import ghidra.program.model.listing.DataIterator;
import ghidra.program.model.listing.Function;
import ghidra.program.model.listing.FunctionIterator;
import ghidra.program.model.listing.Instruction;
import ghidra.program.model.listing.InstructionIterator;
import ghidra.program.model.mem.Memory;
import ghidra.program.model.mem.MemoryBlock;
import ghidra.program.model.symbol.FlowType;
import ghidra.program.model.symbol.Reference;
import ghidra.program.model.symbol.ReferenceIterator;
import ghidra.program.model.symbol.Symbol;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;

public class ReaDump extends GhidraScript {
    private final StringBuilder out = new StringBuilder();

    @Override
    protected void run() throws Exception {
        String[] a = getScriptArgs();
        if (a.length < 2) {
            printerr("usage: ReaDump.java <out-file> <mode> [argument]");
            return;
        }
        String outFile = a[0];
        String mode = a[1];
        String arg = a.length > 2 ? a[2] : "";

        try {
            switch (mode) {
                case "info":      info(); break;
                case "strings":   strings(arg); break;
                case "functions": functions(arg); break;
                case "disasm":    disasm(arg); break;
                case "decompile": decompile(arg); break;
                case "cfg":       cfg(arg); break;
                case "xrefs":     xrefs(arg); break;
                case "search":    search(arg); break;
                default:          throw new IllegalArgumentException("unknown mode: " + mode);
            }
        } catch (Exception e) {
            out.append("ERROR: ").append(e.getMessage()).append('\n');
            printerr("ERROR: " + e.getMessage());
        }
        Files.writeString(Path.of(outFile), out.toString());
    }

    private void line(String s) {
        out.append(s).append('\n');
    }

    /* ---------- info ---------- */

    private void info() {
        int total = 0, named = 0;
        for (Function f : currentProgram.getFunctionManager().getFunctions(true)) {
            total++;
            if (!isDefaultName(f)) named++;
        }
        long strings = 0;
        for (DataIterator it = currentProgram.getListing().getDefinedData(true); it.hasNext(); )
            if (StringDataInstance.getStringDataInstance(it.next()) != StringDataInstance.NULL_INSTANCE) strings++;

        kv("name", currentProgram.getName());
        kv("format", currentProgram.getExecutableFormat());
        kv("language", currentProgram.getLanguageID().toString());
        kv("compiler", currentProgram.getCompilerSpec().getCompilerSpecID().toString());
        kv("bits", String.valueOf(currentProgram.getDefaultPointerSize() * 8));
        kv("endian", currentProgram.getLanguage().isBigEndian() ? "big" : "little");
        kv("image base", currentProgram.getImageBase().toString());
        for (Address e : currentProgram.getSymbolTable().getExternalEntryPointIterator()) {
            Symbol s = currentProgram.getSymbolTable().getPrimarySymbol(e);
            kv("entry point", e + (s != null ? "  " + s.getName() : ""));
        }
        kv("functions", total + " (" + named + " with a real name)");
        kv("strings", String.valueOf(strings));
        kv("sha256", currentProgram.getExecutableSHA256());
        line("sections:");
        for (MemoryBlock b : currentProgram.getMemory().getBlocks()) {
            String perms = (b.isRead() ? "r" : "-") + (b.isWrite() ? "w" : "-") + (b.isExecute() ? "x" : "-");
            line(String.format("  %-14s %s  %8d  %s%s", b.getName(), b.getStart(), b.getSize(), perms,
                    b.isInitialized() ? "" : "  (uninitialized)"));
        }
    }

    private void kv(String key, String value) {
        line(String.format("%-12s %s", key, value));
    }

    /* ---------- strings ---------- */

    private void strings(String filter) {
        List<String> needles = needles(filter);
        int shown = 0;
        for (DataIterator it = currentProgram.getListing().getDefinedData(true); it.hasNext(); ) {
            Data d = it.next();
            StringDataInstance sdi = StringDataInstance.getStringDataInstance(d);
            if (sdi == StringDataInstance.NULL_INSTANCE) continue;
            String s = sdi.getStringValue();
            if (s == null) continue;
            if (!needles.isEmpty() && needles.stream().noneMatch(n -> s.toLowerCase(Locale.ROOT).contains(n))) continue;
            line(String.format("%s  %4d  \"%s\"", d.getAddress(), s.length(), escape(s)));
            shown++;
        }
        if (shown == 0) line("(no matching strings)");
    }

    /* ---------- functions ---------- */

    private void functions(String filter) {
        List<Function> all = new ArrayList<>();
        for (FunctionIterator it = currentProgram.getFunctionManager().getFunctions(true); it.hasNext(); ) all.add(it.next());

        List<Function> shown = all;
        String heading = all.size() + " functions";
        if (filter.startsWith("top:")) {
            int n = Integer.parseInt(filter.substring(4));
            shown = new ArrayList<>(all);
            shown.sort(Comparator.comparingLong((Function f) -> f.getBody().getNumAddresses()).reversed());
            shown = shown.subList(0, Math.min(n, shown.size()));
            heading += ", the " + shown.size() + " largest";
        } else if (!filter.isEmpty()) {
            List<String> needles = needles(filter);
            shown = new ArrayList<>();
            for (Function f : all) {
                String n = f.getName().toLowerCase(Locale.ROOT);
                String addr = f.getEntryPoint().toString().toLowerCase(Locale.ROOT);
                if (needles.stream().anyMatch(x -> n.contains(x) || addr.endsWith(x.replaceFirst("^0x", ""))))
                    shown.add(f);
            }
            heading += ", " + shown.size() + " match";
        }
        line("# " + heading);
        for (Function f : shown)
            line(String.format("%s  %6d  %s", f.getEntryPoint(), f.getBody().getNumAddresses(), f.getName()));
    }

    /* ---------- disasm / decompile / cfg ---------- */

    private void disasm(String arg) throws Exception {
        Function f = function(arg);
        line("; " + f.getName() + " @ " + f.getEntryPoint() + ", " + f.getBody().getNumAddresses() + " bytes");
        for (InstructionIterator it = currentProgram.getListing().getInstructions(f.getBody(), true); it.hasNext(); ) {
            Instruction ins = it.next();
            line(String.format("0x%s  %s", ins.getAddress(), ins));
        }
    }

    private void decompile(String arg) throws Exception {
        Function f = function(arg);
        DecompInterface di = new DecompInterface();
        try {
            di.openProgram(currentProgram);
            DecompileResults r = di.decompileFunction(f, 120, monitor);
            if (!r.decompileCompleted() || r.getDecompiledFunction() == null)
                throw new IllegalStateException("decompiler failed on " + f.getName() + ": " + r.getErrorMessage());
            out.append(r.getDecompiledFunction().getC());
        } finally {
            di.dispose();
        }
    }

    private void cfg(String arg) throws Exception {
        Function f = function(arg);
        AddressSet body = new AddressSet(f.getBody());
        BasicBlockModel model = new BasicBlockModel(currentProgram);
        List<CodeBlock> blocks = new ArrayList<>();
        for (CodeBlockIterator it = model.getCodeBlocksContaining(body, monitor); it.hasNext(); ) blocks.add(it.next());
        blocks.sort(Comparator.comparing(CodeBlock::getMinAddress));

        out.append("{\n \"function\": ").append(json(f.getName()))
           .append(",\n \"address\": ").append(json("0x" + f.getEntryPoint()))
           .append(",\n \"blocks\": [\n");
        for (int i = 0; i < blocks.size(); i++) {
            CodeBlock b = blocks.get(i);
            Address jump = null, fail = null;
            for (CodeBlockReferenceIterator d = b.getDestinations(monitor); d.hasNext(); ) {
                CodeBlockReference ref = d.next();
                FlowType ft = ref.getFlowType();
                Address to = ref.getDestinationAddress();
                if (!body.contains(to) || ft.isCall()) continue;
                if (ft.isJump()) jump = to;
                else if (ft.isFallthrough()) fail = to;
            }
            if (jump == null) { jump = fail; fail = null; } // plain fall-through: one edge
            out.append("  {\"addr\": ").append(json("0x" + b.getMinAddress()))
               .append(", \"jump\": ").append(jump == null ? "null" : json("0x" + jump))
               .append(", \"fail\": ").append(fail == null ? "null" : json("0x" + fail))
               .append(", \"ins\": [\n");
            List<Instruction> ins = new ArrayList<>();
            for (InstructionIterator it = currentProgram.getListing().getInstructions(b, true); it.hasNext(); ) ins.add(it.next());
            for (int j = 0; j < ins.size(); j++)
                out.append("    {\"addr\": ").append(json("0x" + ins.get(j).getAddress()))
                   .append(", \"text\": ").append(json(ins.get(j).toString())).append("}")
                   .append(j + 1 < ins.size() ? ",\n" : "\n");
            out.append("  ]}").append(i + 1 < blocks.size() ? ",\n" : "\n");
        }
        out.append(" ]\n}\n");
    }

    /* ---------- xrefs / search ---------- */

    private void xrefs(String arg) throws Exception {
        Address target = address(arg);
        Function self = currentProgram.getFunctionManager().getFunctionAt(target);
        line("; references to " + target + (self != null ? "  (" + self.getName() + ")" : ""));
        int n = 0;
        for (ReferenceIterator it = currentProgram.getReferenceManager().getReferencesTo(target); it.hasNext(); ) {
            Reference r = it.next();
            Function in = currentProgram.getFunctionManager().getFunctionContaining(r.getFromAddress());
            line(String.format("0x%s  %-22s in %s", r.getFromAddress(), r.getReferenceType(),
                    in == null ? "(no function)" : in.getName() + " @ " + in.getEntryPoint()));
            n++;
        }
        if (n == 0) line("(none: nothing references this address)");
    }

    private void search(String hex) throws Exception {
        String h = hex.replaceAll("[^0-9a-fA-F]", "");
        if (h.length() < 2 || h.length() % 2 != 0) throw new IllegalArgumentException("search needs an even number of hex digits");
        byte[] pattern = new byte[h.length() / 2];
        for (int i = 0; i < pattern.length; i++) pattern[i] = (byte) Integer.parseInt(h.substring(2 * i, 2 * i + 2), 16);

        Memory mem = currentProgram.getMemory();
        Address at = mem.getMinAddress();
        int n = 0;
        while (at != null && n < 200) {
            at = mem.findBytes(at, pattern, null, true, monitor);
            if (at == null) break;
            Function in = currentProgram.getFunctionManager().getFunctionContaining(at);
            MemoryBlock b = mem.getBlock(at);
            line(String.format("0x%s  %-10s %s", at, b == null ? "" : b.getName(),
                    in == null ? "" : "in " + in.getName()));
            n++;
            try { at = at.add(1); } catch (Exception e) { break; }
        }
        if (n == 0) line("(no match)");
    }

    /* ---------- helpers ---------- */

    private static boolean isDefaultName(Function f) {
        String n = f.getName();
        return n.startsWith("FUN_") || n.startsWith("thunk_FUN_") || n.equals("entry");
    }

    private Address address(String s) {
        if (s.isEmpty()) throw new IllegalArgumentException("this mode needs an address or function name");
        if (s.matches("(?i)(0x)?[0-9a-f]{4,}")) {
            Address a = toAddr(s.toLowerCase(Locale.ROOT).startsWith("0x") ? s : "0x" + s);
            if (a != null) return a;
        }
        Function f = byName(s);
        if (f != null) return f.getEntryPoint();
        throw new IllegalArgumentException("no function or address named '" + s + "'");
    }

    private Function byName(String name) {
        for (Function f : currentProgram.getFunctionManager().getFunctions(true))
            if (f.getName().equals(name)) return f;
        return null;
    }

    private Function function(String s) {
        Address a = address(s);
        Function f = currentProgram.getFunctionManager().getFunctionContaining(a);
        MemoryBlock block = currentProgram.getMemory().getBlock(a);
        if (f == null && block != null && block.isExecute()) {
            // the analysis can miss a function (Ghidra 12.2 misses main in the hard sample): create it, like F in the GUI
            disassemble(a);
            f = createFunction(a, null);
        }
        if (f == null) throw new IllegalArgumentException("there is no function at " + a);
        return f;
    }

    private static List<String> needles(String filter) {
        List<String> r = new ArrayList<>();
        for (String s : filter.split(",")) if (!s.isBlank()) r.add(s.trim().toLowerCase(Locale.ROOT));
        return r;
    }

    private static String escape(String s) {
        StringBuilder b = new StringBuilder();
        for (char c : s.toCharArray()) {
            if (c == '\n') b.append("\\n");
            else if (c == '\r') b.append("\\r");
            else if (c == '\t') b.append("\\t");
            else if (c == '"') b.append("\\\"");
            else if (c < 0x20 || c == 0x7f) b.append(String.format("\\x%02x", (int) c));
            else b.append(c);
        }
        return b.toString();
    }

    private static String json(String s) {
        StringBuilder b = new StringBuilder("\"");
        for (char c : s.toCharArray()) {
            if (c == '"' || c == '\\') b.append('\\').append(c);
            else if (c < 0x20) b.append(String.format("\\u%04x", (int) c));
            else b.append(c);
        }
        return b.append('"').toString();
    }
}
