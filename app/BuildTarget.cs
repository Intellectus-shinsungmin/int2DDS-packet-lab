using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

namespace PacketLab {
    public sealed class BuildTarget {
        public string Mode = "builtin", WindowsRoot = "", LinuxRoot = "", Distro = "Ubuntu";
        public string Slot = "", LastWslSlot = "", LastWindowsSlot = "";
        public int SettingsVersion;
        internal bool IsOldDefault() {
            return SettingsVersion == 0 && (Mode == "wsl" || Mode == "windows") &&
                TypeName == "LabText" && Fields != null && Fields.Length == 1 &&
                Fields[0] != null && Fields[0].SequenceEqual(new[]{"message","string"});
        }
        [ScriptIgnore]
        public bool Builtin { get { return Mode == "builtin" || Mode == "builtin-cyclone" || Mode == "builtin-fastdds"; } }
        [ScriptIgnore]
        public bool Native { get { return Mode == "builtin-cyclone" || Mode == "builtin-fastdds"; } }
        internal static readonly string AppVersion = typeof(BuildTarget).Assembly.GetName().Version.ToString(3);
        public const string DefaultType = "HelloWorld";
        static readonly string Int2DDSVersion = Assembly.GetExecutingAssembly()
            .GetCustomAttributes<AssemblyMetadataAttribute>()
            .Where(a => a.Key == "Int2DDSVersion").Select(a => a.Value).FirstOrDefault();
        public string TypeName = DefaultType;
        public string[][] Fields = new[]{new[]{"message","string"}};
        static readonly Dictionary<string,string> Kinds = new Dictionary<string,string> {
            {"string","string"}, {"bool","boolean"}, {"int32","long"}, {"uint32","unsigned long"},
            {"float32","float"}, {"float64","double"}
        };

        public static string Idl(IList schema) {
            var name = (string)schema[0];
            var fields = (IList)schema[1];
            const string identifier = @"\A[A-Za-z][A-Za-z0-9_]{0,62}\z";
            if (!Regex.IsMatch(name,identifier) || fields.Count < 1 || fields.Count > 32)
                throw new Exception("타입 이름과 필드 수를 확인하세요.");
            var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            var idl = new StringBuilder("@final\nstruct " + name + " {\n");
            foreach (IList field in fields) {
                string kind;
                if (!Regex.IsMatch((string)field[0],identifier) || !names.Add((string)field[0]) ||
                    !Kinds.TryGetValue((string)field[1],out kind))
                    throw new Exception("필드 이름, 중복 또는 타입을 확인하세요.");
                idl.Append("    ").Append(kind).Append(" ").Append(field[0]).Append(";\n");
            }
            return idl.Append("};\n").ToString();
        }
        public string CompiledIdl() { return Idl(new object[]{TypeName,Fields}); }
        public bool Available() {
            if (!Builtin) return ValidSlot.IsMatch(Slot ?? "") && File.Exists(Path.Combine(LocalRoot,Worker));
            if (!File.Exists(Worker)) return false;
            var dir = AppDomain.CurrentDomain.BaseDirectory;
            if (Mode == "builtin-cyclone") return File.Exists(Path.Combine(dir,"ddsc.dll"));
            if (Mode == "builtin-fastdds") return File.Exists(Path.Combine(dir,"fastdds-3.6.dll"))
                && File.Exists(Path.Combine(dir,"fastcdr-2.5.dll"));
            return true;
        }
        bool Linux { get { return Mode == "wsl"; } }
        string Root { get { return Linux ? LinuxRoot : WindowsRoot; } }
        string LocalRoot {
            get { return Linux ? @"\\wsl.localhost\" + Distro + Root.Replace('/','\\') : WindowsRoot; }
        }
        internal bool Packaging { get; set; }
        string Output { get { return "target/packet-lab-" + (Packaging ? "package" : Mode); } }
        string Worker {
            get { return Builtin ? Path.Combine(AppDomain.CurrentDomain.BaseDirectory,
                Mode == "builtin-cyclone" ? "packet_lab_cyclone.exe" :
                Mode == "builtin-fastdds" ? "packet_lab_fastdds.exe" : "packet_lab.exe")
                : Output + "/debug/packet_lab_" + Slot + (Linux ? "" : ".exe"); }
        }
        [ScriptIgnore]
        public string Label {
            get { return Builtin ? (Mode == "builtin-cyclone" ? "Cyclone DDS 11.1.1" :
                Mode == "builtin-fastdds" ? "Fast DDS 3.6.3" : "int2DDS " + Int2DDSVersion) + " · 내장 · Windows x64" :
                "int2DDS · " +
                (Linux ? "WSL2 · " + Distro : "Windows") + "  /  " + Root; }
        }
        public object Info() {
            return new { label = Label, appVersion = AppVersion, int2ddsVersion = Int2DDSVersion, environment = Mode, distro = Distro, windows = WindowsRoot,
                         wsl = LinuxRoot, schema = new object[]{TypeName,Fields}, available = Available() };
        }

        static readonly Regex ValidSlot = new Regex(@"\A[ab](?:[a-f0-9]{16})?\z");
        string Work { get { return Path.Combine(LocalRoot,Output,"typed-"+Slot); } }
        string Stamp {
            get {
                var file = new FileInfo(Path.Combine(LocalRoot,Worker));
                if (!file.Exists || file.Length == 0) throw new IOException("빌드 실행 파일이 없습니다.");
                return file.Length + "-" + file.LastWriteTimeUtc.Ticks;
            }
        }

        public BuildTarget Source(string mode, string root, string distro) {
            var next = (BuildTarget)MemberwiseClone();
            if (Mode=="wsl") next.LastWslSlot=Slot;
            if (Mode=="windows") next.LastWindowsSlot=Slot;
            next.Mode = mode;
            next.Slot = "";
            if (mode == "wsl") {
                if (root!=LinuxRoot || distro!=Distro) next.LastWslSlot="";
                next.LinuxRoot = root;
                next.Distro = distro;
            }
            if (mode == "windows") {
                if (!String.Equals(root,WindowsRoot,StringComparison.OrdinalIgnoreCase)) next.LastWindowsSlot="";
                next.WindowsRoot = root;
            }
            next.CheckRoot();
            return next;
        }

        // Older builds have no success marker. Only accept the exact IDL emitted by Packet Lab.
        bool ReadBuild(string workerSource) {
            var idl = File.ReadAllText(Path.Combine(Work,"Packet.idl")).Replace("\r\n","\n");
            var lines = idl.Split('\n');
            if (lines.Length < 5 || lines.Length > 36) return false;
            var type = Regex.Match(lines[1],@"\Astruct ([A-Za-z][A-Za-z0-9_]{0,62}) \{\z");
            if (!type.Success) return false;
            TypeName = type.Groups[1].Value;
            var members = new List<string[]>();
            foreach (var line in lines.Skip(2).Take(lines.Length-4)) {
                var field = Regex.Match(line,@"\A    ([a-z ]+) ([A-Za-z][A-Za-z0-9_]{0,62});\z");
                var kind = Kinds.FirstOrDefault(k=>k.Value==field.Groups[1].Value).Key;
                if (!field.Success || kind==null) return false;
                members.Add(new[]{field.Groups[2].Value,kind});
            }
            Fields = members.ToArray();
            if (members.Select(m=>m[0]).Distinct(StringComparer.OrdinalIgnoreCase).Count()!=members.Count ||
                CompiledIdl()!=idl || !Available()) return false;
            var worker = Path.Combine(LocalRoot,Worker);
            if (File.ReadAllText(Path.Combine(Work,"worker.rs")).Replace("\r\n","\n")!=workerSource) return false;
            if (Slot.Length > 1) return File.ReadAllText(Path.Combine(Work,"build.ok")) == Stamp+"\n"+idl;
            var built = File.GetLastWriteTimeUtc(worker);
            foreach (var name in new[]{"Packet.idl","worker.rs","sample.rs","main.rs","Cargo.toml"}) {
                var file = new FileInfo(Path.Combine(Work,name));
                if (!file.Exists || file.LastWriteTimeUtc > built) return false;
            }
            return File.ReadAllText(Path.Combine(Work,"main.rs")).Contains("type Packet = sample::"+TypeName+";");
        }

        IEnumerable<BuildTarget> Builds() {
            if (Builtin) yield break;
            var directory = Path.Combine(LocalRoot,Output);
            if (!Directory.Exists(directory)) yield break;
            var workerSource = Snapshot.Resource("worker.rs").Replace("\r\n","\n");
            foreach (var path in Directory.EnumerateDirectories(directory,"typed-*")) {
                var item = (BuildTarget)MemberwiseClone();
                item.Slot = Path.GetFileName(path).Substring(6);
                if (!ValidSlot.IsMatch(item.Slot)) continue;
                try {
                    if (!item.ReadBuild(workerSource)) continue;
                } catch (IOException) { continue; }
                  catch (UnauthorizedAccessException) { continue; }
                yield return item;
            }
        }

        public object PreviousBuilds() {
            var preferred = Linux ? LastWslSlot : LastWindowsSlot;
            return Builds().OrderByDescending(b=>File.GetLastWriteTimeUtc(Path.Combine(b.LocalRoot,b.Worker)))
                .GroupBy(b=>b.CompiledIdl()).Select(g=>g.First())
                .OrderByDescending(b=>b.Slot==preferred).Select(b=>new {
                    slot=b.Slot, stamp=b.Stamp, schema=new object[]{b.TypeName,b.Fields},
                    date=File.GetLastWriteTime(Path.Combine(b.LocalRoot,b.Worker)).ToString("yyyy-MM-dd HH:mm")
                }).ToArray();
        }

        public BuildTarget Restore(string slot, string stamp, IList schema) {
            var idl = Idl(schema);
            var match = Builds().FirstOrDefault(b=>b.Slot==slot && b.Stamp==stamp && b.CompiledIdl()==idl);
            if (match==null) throw new Exception("이전 빌드가 없어졌거나 변경되었습니다. 설정을 다시 열거나 새로 빌드하세요.");
            match.Validate();
            return match;
        }

        string NextSlot() {
            var idl = CompiledIdl();
            string key;
            using (var sha = System.Security.Cryptography.SHA256.Create()) {
                key = BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(idl)),0,8)
                    .Replace("-","").ToLowerInvariant();
            }
            var preferred = Linux ? LastWslSlot : LastWindowsSlot;
            if (preferred=="a"+key || preferred=="b"+key)
                return (preferred[0]=='a' ? "b" : "a")+key;
            var previous = Builds().Where(b=>b.CompiledIdl()==idl)
                .OrderByDescending(b=>File.GetLastWriteTimeUtc(Path.Combine(b.LocalRoot,b.Worker))).FirstOrDefault();
            return (previous!=null && previous.Slot=="a"+key ? "b" : "a")+key;
        }

        public BuildTarget Select(string mode, string root, string distro, IList schema) {
            var next = Source(mode,root,distro);
            if (next.Builtin) {
                next.Slot="";
                next.TypeName=DefaultType;
                next.Fields=new[]{new[]{"message","string"}};
            } else {
                Idl(schema);
                next.TypeName=(string)schema[0];
                next.Fields=((IList)schema[1]).Cast<IList>().Select(f=>new[]{(string)f[0],(string)f[1]}).ToArray();
                next.Slot = next.NextSlot();
            }
            return next;
        }

        void CheckRoot() {
            if (Builtin) return;
            if (Linux) {
                if (!Regex.IsMatch(Distro, @"^[\w.-]+$") || Distro == "." || Distro == ".." ||
                    !Root.StartsWith("/") || Root.Contains("\\") || Root.Split('/').Contains(".."))
                    throw new Exception("WSL 배포판 및 Linux 절대 경로를 확인하세요.");
            } else if (Mode != "windows" || !Regex.IsMatch(Root, @"^[A-Za-z]:[\\/]")) {
                throw new Exception("Windows 드라이브의 절대 경로를 입력하세요. WSL 경로는 WSL2를 선택하세요.");
            }
            foreach (var file in new[]{"Cargo.toml","dds/Cargo.toml","derive/Cargo.toml","idl/Cargo.toml"})
                if (!File.Exists(Path.Combine(LocalRoot,file)))
                    throw new Exception(file + " 파일을 찾을 수 없습니다. 배포판과 소스 경로를 확인하세요.");
        }

        public void Validate() {
            CheckRoot();
            if (Builtin && !Available()) throw new Exception("내장 실행 파일 또는 DLL이 없습니다. 패키지 전체를 다시 설치하거나 압축 해제하세요.");
            if (!Builtin && !Available())
                throw new Exception("실행 파일이 없습니다. 빌드 설정에서 다시 빌드하세요.");
            if (!Builtin && Slot.Length>1 && File.ReadAllText(Path.Combine(Work,"build.ok"))!=Stamp+"\n"+CompiledIdl())
                throw new Exception("저장한 빌드가 변경되었습니다. 빌드 설정을 확인하세요.");
        }

        static string Quote(string arg) {
            if (arg.Length > 0 && !arg.Any(c => Char.IsWhiteSpace(c) || c == '"')) return arg;
            return "\"" + Regex.Replace(arg, "(\\\\*)(\"|$)", m =>
                new string('\\', m.Groups[1].Length * 2) + (m.Groups[2].Length == 0 ? "" : "\\\"")) + "\"";
        }

        ProcessStartInfo Command(string program, params string[] args) {
            if (Linux) {
                args = new[]{"--distribution", Distro, "--cd", Root, "--exec", program}.Concat(args).ToArray();
                program = Path.Combine(Environment.SystemDirectory, "wsl.exe");
            }
            return new ProcessStartInfo(program, String.Join(" ",args.Select(Quote))) {
                UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true,
                RedirectStandardError = true, StandardOutputEncoding = Encoding.UTF8,
                StandardErrorEncoding = Encoding.UTF8,
                WorkingDirectory = Mode == "windows" ? Root : Engine.Home
            };
        }

        public ProcessStartInfo Run(params string[] args) {
            if (Builtin) return Command(Worker, args);
            if (!Linux) return Command(Path.Combine(Root,Worker), args);
            return Command("/usr/bin/env", new[]{"-u","INT2DDS_NETWORK_IP","-u","INT2DDS_NETWORK_INTERFACE",
                "-u","INT2DDS_EXTERNAL_ADDRESS","INT2DDS_USE_LOOPBACK_INTERFACE=true",
                "INT2DDS_FORCE_LOOPBACK_MULTICAST=true","INT2DDS_TRANSPORT="+args[1],"./"+Worker}
                .Concat(args).ToArray());
        }

        void Cargo(IProgress<string> progress, Action<Process> running, params string[] args) {
            var psi = Linux ? Command("/bin/sh", new[]{"-c",
                "export PATH=\"$HOME/.cargo/bin:$PATH\"; export CARGO_NET_OFFLINE=false; exec cargo \"$@\"",
                "cargo"}.Concat(args).ToArray()) : Command("cargo.exe",args);
            psi.EnvironmentVariables["CARGO_NET_OFFLINE"]="false";
            Compile(psi, progress, running);
        }

        void Compile(ProcessStartInfo psi, IProgress<string> progress, Action<Process> running) {
            progress.Report(psi.FileName + " " + psi.Arguments);
            using (var child = new Process {StartInfo=psi}) {
                DataReceivedEventHandler output = (s,e) => { if(e.Data!=null) progress.Report(e.Data); };
                child.OutputDataReceived += output;
                child.ErrorDataReceived += output;
                child.Start();
                running(child);
                try {
                    child.BeginOutputReadLine();
                    child.BeginErrorReadLine();
                    child.WaitForExit();
                    if (child.ExitCode != 0)
                        throw new Exception("빌드 실패 · 기존 타입과 실행 파일을 유지합니다. 로그를 확인하세요.");
                } finally { running(null); }
            }
        }

        public void Build(IProgress<string> progress, Action<Process> running, Action<string> collectLicenses = null) {
            CheckRoot();
            if (Builtin) { Validate(); return; }
            progress.Report(Label);
            var relative = Output + "/typed-" + Slot;
            var work = Path.Combine(LocalRoot,relative);
            Directory.CreateDirectory(work);
            var marker = Path.Combine(work,"build.ok");
            if (!Packaging && File.Exists(marker)) File.Delete(marker);
            File.WriteAllText(Path.Combine(work,"Packet.idl"),CompiledIdl());
            progress.Report("1 / 2 · IDL에서 Rust 타입 생성 중");
            Cargo(progress,running,"run","-p","int2dds-idl","--bin","int2dds-idl","--target-dir",Output,
                  "--",relative+"/Packet.idl","--rust",relative+"/sample.rs");
            var generated = File.ReadAllText(Path.Combine(work,"sample.rs"));
            var types = Regex.Matches(generated,@"(?m)^pub struct ([a-zA-Z_][a-zA-Z_0-9]*)\s*\{");
            if (types.Count != 1) throw new Exception("IDL 생성 결과에 구조체가 한 개 있어야 합니다.");
            var entry = "mod sample;\nmod worker;\ntype Packet = sample::"+types[0].Groups[1].Value+
                ";\nconst TYPE_NAME: &str = \""+TypeName+"\";\nfn main() { worker::run(); }\n";
            File.WriteAllText(Path.Combine(work,"main.rs"),entry);
            File.WriteAllText(Path.Combine(work,"worker.rs"),Snapshot.Resource("worker.rs"));
            using (var staging = new Snapshot()) {
                var dds = "../../../dds";
                if (!File.ReadAllText(Path.Combine(LocalRoot,"dds/Cargo.toml")).Contains("packet-lab") ||
                    !File.ReadAllText(Path.Combine(LocalRoot,"dds/src/lib.rs")).Contains("pub mod packet_lab")) {
                    progress.Report("Packet Lab 어댑터를 소스 복사본에 적용하는 중…");
                    var source = "source-" + Guid.NewGuid().ToString("N");
                    staging.Create(LocalRoot,Path.Combine(LocalRoot,Output,source));
                    dds = "../"+source+"/dds";
                }
                var name = "packet_lab_"+Slot;
                var manifest = "[workspace]\n[package]\nname=\""+name+"\"\nversion=\"0.1.0\"\nedition=\"2021\"\nlicense=\"Apache-2.0\"\n"+
                    "[[bin]]\nname=\""+name+"\"\npath=\"main.rs\"\n[dependencies]\n"+
                    "int2dds={path=\""+dds+"\",features=[\"packet-lab\"]}\n"+
                    "serde_json=\"1\"\nlog=\"0.4\"\nspeedy=\"0.8\"\n[profile.dev]\nopt-level=1\n";
                File.WriteAllText(Path.Combine(work,"Cargo.toml"),manifest);
                var lockFile = Path.Combine(LocalRoot,"Cargo.lock");
                if (File.Exists(lockFile)) File.Copy(lockFile,Path.Combine(work,"Cargo.lock"),true);
                progress.Report("2 / 2 · "+TypeName+" 타입으로 Pub/Sub 컴파일 중");
                Cargo(progress,running,"build","--manifest-path",relative+"/Cargo.toml","--target-dir",Output);
                if (collectLicenses!=null) collectLicenses(Path.Combine(work,"Cargo.toml"));
            }
            if (!Packaging) File.WriteAllText(marker,Stamp+"\n"+CompiledIdl());
            Validate();
        }
    }

    sealed class Snapshot : IDisposable {
        readonly Stack<string> files = new Stack<string>(), dirs = new Stack<string>();
        public static string Resource(string name) {
            using (var reader = new StreamReader(Assembly.GetExecutingAssembly().GetManifestResourceStream(name)))
                return reader.ReadToEnd();
        }
        void Write(string path, string content) {
            if (!File.Exists(path)) files.Push(path);
            File.WriteAllText(path,content);
        }
        void Copy(string from,string to) {
            Directory.CreateDirectory(to);
            dirs.Push(to);
            foreach (var path in Directory.EnumerateFileSystemEntries(from)) {
                var attr = File.GetAttributes(path);
                if ((attr & FileAttributes.ReparsePoint) != 0) throw new Exception("링크된 경로는 지원하지 않습니다. "+path);
                var dest = Path.Combine(to,Path.GetFileName(path));
                if ((attr & FileAttributes.Directory) != 0) {
                    if (Path.GetFileName(path)!="target" && Path.GetFileName(path)!=".git") Copy(path,dest);
                } else {
                    File.Copy(path,dest);
                    files.Push(dest);
                }
            }
        }
        public void Create(string root,string work) {
            Directory.CreateDirectory(work);
            dirs.Push(work);
            var workspace = File.ReadAllText(Path.Combine(root,"Cargo.toml"));
            workspace = Regex.Replace(workspace,@"(?m)^(members|default-members)\s*=\s*\[[^\]]*\]",
                "$1 = [\"dds\", \"derive\"]");
            Write(Path.Combine(work,"Cargo.toml"), workspace);
            var lockFile = Path.Combine(root,"Cargo.lock");
            if (File.Exists(lockFile)) Write(Path.Combine(work,"Cargo.lock"),File.ReadAllText(lockFile));
            foreach (var name in new[]{"dds","derive"}) Copy(Path.Combine(root,name),Path.Combine(work,name));
            var dds = Path.Combine(work,"dds");
            var manifest = Path.Combine(dds,"Cargo.toml");
            var contents = File.ReadAllText(manifest);
            if (!contents.Contains("packet-lab"))
                Write(manifest,contents.Replace("[features]","[features]\npacket-lab = []"));
            var lib = Path.Combine(dds,"src/lib.rs");
            var bridge = Path.Combine(dds,"src/rtps/dcps_bridge/dcps_bridge.rs");
            if (!File.ReadAllText(lib).Contains("pub mod packet_lab"))
                File.AppendAllText(lib,"\n"+Resource("endpoint.rs"));
            if (!File.ReadAllText(bridge).Contains("fn lab_transport("))
                File.AppendAllText(bridge,"\nimpl DcpsBridge { pub(crate) fn lab_transport(&self) -> Arc<dyn TransportPlugin> { self.socket.transport() } }\n");
            var listener = Path.Combine(dds,"src/rtps/task/user_traffic/user_unicast_listening_task.rs");
            var code = File.ReadAllText(listener);
            if (!code.Contains("RTPS RX "))
                Write(listener,code.Replace("let mut message_receiver =",
                    "log::info!(\"RTPS RX {} bytes\", bytes.len());\nlet mut message_receiver ="));
        }
        public void Dispose() {
            foreach (var f in files) try { File.Delete(f); } catch (IOException) {}
            foreach (var d in dirs) try { Directory.Delete(d); } catch (IOException) {}
        }
    }
}
