using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using Map = System.Collections.Generic.Dictionary<string, object>;

namespace PacketLab {
    sealed class Engine {
        public static readonly string Home = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "int2DDS", "PacketLab");
        readonly string settings = Path.Combine(Home, "settings.json");
        readonly JavaScriptSerializer json = new JavaScriptSerializer();
        readonly object gate = new object(), sync = new object();
        readonly Map ready = new Map();
        readonly Dictionary<string, Process> children = new Dictionary<string, Process>();
        readonly Queue<object[]> logs = new Queue<object[]>();
        int sequence, session, matches;
        bool closed;
        Map config = new Map();
        BuildTarget target = new BuildTarget();
        volatile Process compiler;
        static readonly Regex ansi = new Regex(@"\x1b\[[0-9;]*m");
        static readonly Regex endpoint = new Regex(@"^LAB READY ([a-f0-9]{32}) \d+ (\d+)$");

        string backup;

        void SaveTarget(BuildTarget value) {
            var temp = settings + "." + Guid.NewGuid().ToString("N") + ".tmp";
            try {
                value.SettingsVersion = 1;
                File.WriteAllText(temp, json.Serialize(value));
                if (File.Exists(settings)) File.Replace(temp, settings, backup);
                else File.Move(temp, settings);
                backup = null;
            } finally {
                if (File.Exists(temp)) File.Delete(temp);
            }
        }

        public Engine() {
            Directory.CreateDirectory(Home);
            try {
                if (File.Exists(settings)) {
                    var saved = json.Deserialize<BuildTarget>(File.ReadAllText(settings));
                    bool legacy = saved.Mode == "cyclone" || saved.Mode == "fastdds";
                    bool oldSource = saved.IsOldDefault();
                    if (legacy || oldSource || (saved.Builtin && saved.TypeName != BuildTarget.DefaultType)) {
                        var mode = legacy ? "builtin-" + saved.Mode : oldSource ? "builtin" : saved.Mode;
                        target = saved.Select(mode, "", "", null);
                        backup = Path.Combine(Home, "settings." + saved.Mode + "." +
                            Guid.NewGuid().ToString("N") + ".bak");
                        var original = backup;
                        try {
                            SaveTarget(target);
                            Log("lab", target.Label + " · " + target.TypeName + "로 전환했습니다. 이전 설정과 타입 백업 · " + original);
                        } catch (Exception e) {
                            Log("lab", "내장 " + target.TypeName + "로 임시 전환했습니다. 설정 백업 및 저장 실패 · " + e.Message);
                        }
                    } else {
                        if (!saved.Builtin && saved.Mode != "windows" && saved.Mode != "wsl")
                            throw new Exception("지원하지 않는 실행 환경입니다.");
                        saved.CompiledIdl();
                        target = saved;
                    }
                }
            } catch (Exception e) {
                Log("lab", "설정 복원 실패 · " + e.Message);
            }
        }

        void Log(string role, string line) {
            if (logs.Count >= 600) logs.Dequeue();
            logs.Enqueue(new object[] { ++sequence, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
                role, line.Length > 4096 ? line.Substring(0,4096) : line });
        }

        void Collect(string role, Process child, string line) {
            if (String.IsNullOrEmpty(line)) return;
            lock (sync) {
                Process active;
                if (!children.TryGetValue(role, out active) || active != child) return;
                line = ansi.Replace(line,"");
                var found = endpoint.Match(line);
                if (found.Success) {
                    ready[role] = new Map { {"guid", found.Groups[1].Value},
                        {"port", UInt16.Parse(found.Groups[2].Value)} };
                }
                int count;
                if (line.StartsWith("LAB MATCH ") && Int32.TryParse(line.Substring(10), out count)) {
                    if (matches == count) return;
                    matches = count;
                }
                Log(role, line);
            }
        }

        void Launch(string role, string mode, int domain, string level) {
            var psi = target.Run(role, mode, domain.ToString(), level);
            psi.EnvironmentVariables["INT2DDS_TRANSPORT"] = mode;
            psi.EnvironmentVariables["INT2DDS_USE_LOOPBACK_INTERFACE"] = "true";
            psi.EnvironmentVariables["INT2DDS_FORCE_LOOPBACK_MULTICAST"] = "true";
            foreach (var name in new[]{"NETWORK_IP","NETWORK_INTERFACE","EXTERNAL_ADDRESS"})
                psi.EnvironmentVariables.Remove("INT2DDS_" + name);
            psi.RedirectStandardInput = true;
            var child = new Process { StartInfo = psi };
            child.OutputDataReceived += (s,e) => Collect(role,child,e.Data);
            child.ErrorDataReceived += (s,e) => Collect(role,child,e.Data);
            child.Start();
            lock (sync) children.Add(role, child);
            child.BeginOutputReadLine();
            child.BeginErrorReadLine();
        }

        void Start(Map body) {
            var mode = (string)body["mode"];
            var level = (string)body["level"];
            int domain = (int)body["domain"];
            if ((mode != "tcp" && mode != "udp") || !new[]{"debug","info","warn","error"}.Contains(level)
                 || domain < 0 || domain > 99) throw new Exception("전송 설정을 확인하세요.");
            if (BuildTarget.Idl((IList)body["schema"]) != target.CompiledIdl())
                throw new Exception("타입 재생성 및 배포를 먼저 실행하세요.");
            target.Validate();
            Stop();
            config = body;
            session++;
            Log("lab", "START " + mode.ToUpperInvariant() + " · Domain " + domain + " · " + target.Label);
            try {
                Launch("rx", mode, domain, level);
                Launch("tx", mode, domain, level);
            } catch { Stop(); throw; }
        }

        void Stop() {
            Process[] old;
            lock (sync) {
                old = children.Values.ToArray();
                children.Clear();
                ready.Clear();
                matches = 0;
            }
            foreach (var child in old) {
                try { child.StandardInput.Close(); } catch (IOException) {}
            }
            foreach (var child in old) {
                try {
                    if (!child.WaitForExit(4000)) child.Kill();
                } catch (InvalidOperationException) {}
                finally { child.Dispose(); }
            }
            if (old.Length > 0) Log("lab","STOP");
        }

        void Write(string role, string line) {
            var child = children[role];
            if (child.HasExited) throw new Exception(role.ToUpperInvariant() + " 프로세스 종료");
            child.StandardInput.WriteLine(line);
            child.StandardInput.Flush();
        }

        object State(int after) {
            lock (sync) {
                foreach (var pair in children) {
                    if (!pair.Value.HasExited || ready.ContainsKey(pair.Key + "_exited")) continue;
                    ready.Remove(pair.Key);
                    ready[pair.Key + "_exited"] = true;
                    matches = 0;
                    Log(pair.Key, "EXIT " + pair.Value.ExitCode);
                }
                if (ready.ContainsKey("rx")) {
                    try { Write("rx", "?"); } catch (IOException) {}
                }
                return new { session, config, matches, running = children.Count != 0,
                    ready = new Map(ready), logs = logs.Where(item => (int)item[0] > after).ToArray() };
            }
        }

        void Send(Map body) {
            string hex = (string)body["hex"];
            if (hex.Length < 2 || hex.Length > 120000 || hex.Length % 2 != 0)
                throw new Exception("1~60000 바이트만 전송할 수 있습니다.");
            var data = new int[hex.Length/2];
            for (int i=0; i<data.Length; i++) data[i] = Convert.ToByte(hex.Substring(i*2,2),16);
            object port;
            lock (sync) {
                if ((int)body["session"] != session || !ready.ContainsKey("rx") || !ready.ContainsKey("tx"))
                    throw new Exception("송수신기가 준비되지 않았습니다.");
                port = ((Map)ready["rx"])["port"];
                Log("lab","TX → 127.0.0.1:" + port + "  " + data.Length + " B  " + hex);
            }
            Write("tx", target.Native ? hex : json.Serialize(new object[]{port, data}));
        }

        public object Handle(string path, Map body, IProgress<string> progress) {
            lock (gate) {
                if (closed) throw new Exception("종료 중");
                switch (path) {
                    case "info": return target.Info();
                    case "state": return State((int)body["after"]);
                    case "send": Send(body); break;
                    case "start": Start(body); break;
                    case "stop": Stop(); break;
                    case "builds":
                    case "reuse":
                    case "build":
                        var environment = (string)body["environment"];
                        var root = (string)body["root"];
                        var distro = (string)body["distro"];
                        if (path=="builds") return target.Source(environment,root,distro).PreviousBuilds();
                        var schema = (IList)body["schema"];
                        BuildTarget next;
                        if (path=="reuse") {
                            next = target.Source(environment,root,distro).Restore(
                                (string)body["slot"], (string)body["stamp"], schema);
                        } else {
                            next = target.Select(environment,root,distro,schema);
                            next.Build(progress, p => compiler = p);
                        }
                        SaveTarget(next);
                        Stop();
                        target = next;
                        var status = (path=="reuse" ? "이전 빌드 적용 완료" : target.Builtin ? "내장 버전 적용 완료" : "빌드 완료 · Pub/Sub 타입 배포 완료") +
                            " · " + target.TypeName;
                        Log("lab",status);
                        progress.Report(status);
                        return target.Info();
                    default: throw new Exception("알 수 없는 요청");
                }
                return null;
            }
        }

        public void Close() {
            var p = compiler;
            if (p != null) {
                try { p.Kill(); } catch (InvalidOperationException) {}
            }
            lock (gate) { closed = true; Stop(); }
        }
    }
}
