using System;
using System.IO;

namespace PacketLab {
    sealed class BuildWorker : IProgress<string> {
        public void Report(string line) { Console.WriteLine(line); }

        static int Main(string[] args) {
            try {
                var target = new BuildTarget {
                    Mode = "windows", WindowsRoot = args[0], Slot = "a", Packaging = true
                };
                target.Build(new BuildWorker(), p => {});
                File.Copy(target.Run().FileName, args[1], true);
                return 0;
            } catch (Exception e) {
                Console.Error.WriteLine(e.Message);
                return 1;
            }
        }
    }
}
