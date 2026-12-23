using System;
using System.IO;
using System.Diagnostics;

namespace PacketLab {
    sealed class BuildWorker : IProgress<string> {
        public void Report(string line) { Console.WriteLine(line); }

        static int Main(string[] args) {
            try {
                var target = new BuildTarget {
                    Mode = "windows", WindowsRoot = args[0], Slot = "a", Packaging = true
                };
                target.Build(new BuildWorker(), p => {}, manifest => {
                    var psi = new ProcessStartInfo(args[2],
                        "generate --locked --fail --manifest-path \"" + manifest +
                        "\" --config \"" + Path.Combine(args[3],"about.toml") +
                        "\" --output-file \"" + args[4] + "\" \"" + Path.Combine(args[3],"about.hbs") + "\"");
                    psi.UseShellExecute = false;
                    Console.WriteLine("Collecting licenses for the compiled Pub/Sub worker");
                    using (var child = Process.Start(psi)) {
                        child.WaitForExit();
                        if (child.ExitCode != 0) throw new Exception("Worker license generation failed.");
                    }
                });
                File.Copy(target.Run().FileName, args[1], true);
                return 0;
            } catch (Exception e) {
                Console.Error.WriteLine(e.Message);
                return 1;
            }
        }
    }
}
