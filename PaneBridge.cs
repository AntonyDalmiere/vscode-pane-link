// Compiled in memory by Windows PowerShell. No input hooks or document text.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Automation;

public static class PaneBridge {
    [StructLayout(LayoutKind.Sequential)] struct Pt { public int x, y; }
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] static extern bool GetCursorPos(out Pt point);
    [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr dpiContext);
    static readonly CultureInfo inv = CultureInfo.InvariantCulture;
    static IntPtr owner;
    class Pane {
        public AutomationElement element;
        public Rect bounds;
        public ScrollPattern scroll;
        public bool Visible() {
            return !element.Current.IsOffscreen && bounds.Equals(element.Current.BoundingRectangle);
        }
        public double Read() {
            return scroll.Current.VerticalScrollPercent;
        }
    }
    static List<Pane> candidates = new List<Pane>();
    static Pane[] panes = new Pane[2];
    static bool BelongsToEditor(IntPtr window) {
        uint pid;
        GetWindowThreadProcessId(window, out pid);
        if (pid == 0) return false;
        using (var proc = Process.GetProcessById((int)pid)) {
            return String.Equals(proc.MainModule.FileName, Environment.GetEnvironmentVariable("PANE_LINK_EXE"),
                StringComparison.OrdinalIgnoreCase);
        }
    }
    static string Detect() {
        owner = GetForegroundWindow();
        if (owner == IntPtr.Zero || !BelongsToEditor(owner)) return "inactive";
        var root = AutomationElement.FromHandle(owner);
        candidates.Clear();
        var boxes = new List<string>();
        var documents = root.FindAll(TreeScope.Descendants,
            new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Document));
        foreach (AutomationElement doc in documents) {
            if (doc.Current.IsOffscreen) continue;
            var bounds = doc.Current.BoundingRectangle;
            if (bounds.IsEmpty || bounds.Width<120 || bounds.Height<100) continue;
            // A webview may scroll in its document or a nested viewport.
            var elements = doc.FindAll(TreeScope.Subtree,
                new PropertyCondition(AutomationElement.IsScrollPatternAvailableProperty,true));
            foreach (AutomationElement el in elements) {
                var r=el.Current.BoundingRectangle;
                if (r.IsEmpty || r.Width<120 || r.Height<100 || el.Current.IsOffscreen ||
                    r.Width<bounds.Width*0.55 || r.Height<bounds.Height*0.5) continue;
                object obj;
                if (!el.TryGetCurrentPattern(ScrollPattern.Pattern,out obj)) continue;
                var pattern=(ScrollPattern)obj;
                if (!pattern.Current.VerticallyScrollable || pattern.Current.VerticalScrollPercent<0) continue;
                if (candidates.Exists(p=>Automation.Compare(p.element,el))) continue;
                candidates.Add(new Pane { element=el, bounds=r, scroll=pattern });
                boxes.Add(String.Format(inv,"[{0:R},{1:R},{2:R},{3:R}]",r.Left,r.Top,r.Width,r.Height));
            }
        }
        return "boxes ["+String.Join(",",boxes.ToArray())+"]";
    }
    static string ReadPair() {
        if (!panes[0].Visible() || !panes[1].Visible()) return "changed";
        int hover=-1;
        Pt p;
        if (GetCursorPos(out p)) {
            var current = new Point(p.x,p.y);
            if (panes[0].bounds.Contains(current)) hover=0;
            else if (panes[1].bounds.Contains(current)) hover=1;
        }
        double a=panes[0].Read(), b=panes[1].Read();
        if (a<0 || b<0) return "changed";
        return String.Format(inv,"read {0:R} {1:R} {2}", a,b,hover);
    }
    static string Handle(string line) {
        if (line=="detect") return Detect();
        if (owner==IntPtr.Zero || GetForegroundWindow()!=owner) return "inactive";
        var parts=line.Split(' ');
        if (parts[0]=="pair") {
            if (parts.Length==4 && parts[3]!="percentage" && parts[3]!="auto")
                throw new Exception("Windows requires scrollbar tracking.");
            for (int i=0;i<2;i++) panes[i]=candidates[Int32.Parse(parts[i+1],inv)];
            if (Automation.Compare(panes[0].element,panes[1].element)) return "waiting";
            return ReadPair();
        }
        if (line=="read") return ReadPair();
        if (parts[0]=="set") {
            double pct=Double.Parse(parts[2],inv);
            if (!(pct>=0 && pct<=100)) throw new Exception("Invalid scroll value.");
            var pane=panes[Int32.Parse(parts[1],inv)];
            if (!pane.Visible() || GetForegroundWindow()!=owner) return "changed";
            pane.scroll.SetScrollPercent(ScrollPattern.NoScroll,pct);
            return "ok";
        }
        throw new Exception("Unexpected pane operation.");
    }
    public static void Run() {
        try { SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch (EntryPointNotFoundException) {}
        string line;
        while ((line=Console.ReadLine())!=null) {
            try { Console.WriteLine(Handle(line)); }
            catch(ElementNotAvailableException) { Console.WriteLine("changed"); }
            catch(Exception err) {
                Console.WriteLine("error "+err.Message.Replace("\r"," ").Replace("\n"," "));
            }
            Console.Out.Flush();
        }
    }
}
