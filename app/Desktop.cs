using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Map = System.Collections.Generic.Dictionary<string, object>;

[assembly: System.Reflection.AssemblyVersion("1.0.4.0")]
[assembly: System.Reflection.AssemblyFileVersion("1.0.4.0")]

namespace PacketLab {
    sealed class Desktop : Form {
        const string Page = "https://packet-lab.invalid/index.html";
        readonly WebView2 view = new WebView2 { Dock = DockStyle.Fill };
        readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 33554432 };
        readonly Engine engine = new Engine();
        bool closing;

        [STAThread]
        static void Main() {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            try { Application.Run(new Desktop()); }
            catch (Exception e) { MessageBox.Show(e.Message, "int2DDS Packet Lab"); }
        }

        Desktop() {
            Text = "int2DDS Packet Lab 1.0.4";
            AutoScaleDimensions = new SizeF(96F, 96F);
            AutoScaleMode = AutoScaleMode.Dpi;
            StartPosition = FormStartPosition.CenterScreen;
            MinimumSize = new Size(640, 440);
            Size = new Size(1440, 960);
            WindowState = FormWindowState.Maximized;
            Controls.Add(view);
            Shown += Initialize;
            FormClosing += Shutdown;
        }

        async void Initialize(object sender, EventArgs args) {
            try {
                var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Engine.Home, "View"));
                await view.EnsureCoreWebView2Async(env);
                var core = view.CoreWebView2;
                core.Settings.AreDevToolsEnabled = false;
                core.Settings.AreDefaultContextMenusEnabled = false;
                core.Settings.IsStatusBarEnabled = false;
                core.Settings.IsGeneralAutofillEnabled = false;
                core.Settings.IsPasswordAutosaveEnabled = false;
                core.SetVirtualHostNameToFolderMapping("packet-lab.invalid",
                    Path.Combine(Application.StartupPath, "ui"), CoreWebView2HostResourceAccessKind.Deny);
                core.NavigationStarting += (s, e) => e.Cancel = e.Uri != Page;
                core.NewWindowRequested += (s, e) => e.Handled = true;
                core.WebMessageReceived += Receive;
                core.Navigate(Page);
            } catch (Exception e) {
                MessageBox.Show("화면을 열 수 없습니다. WebView2 런타임을 확인하세요.\n" + e.Message, Text);
                Close();
            }
        }

        void Post(object data) {
            if (!closing) view.CoreWebView2.PostWebMessageAsJson(json.Serialize(data));
        }

        async void Receive(object sender, CoreWebView2WebMessageReceivedEventArgs args) {
            if (closing || args.Source != Page) return;
            int id = 0;
            try {
                var msg = json.Deserialize<Map>(args.WebMessageAsJson);
                id = (int)msg["id"];
                var body = (Map)msg["body"];
                string path = (string)msg["path"];
                var progress = new Progress<string>(line => Post(new { progress = line }));
                var value = await Task.Run(() => engine.Handle(path, body, progress));
                Post(new { id, value });
            } catch (Exception e) {
                Post(new { id, error = e.Message });
            }
        }

        async void Shutdown(object sender, FormClosingEventArgs e) {
            e.Cancel = true;
            if (closing) return;
            closing = true;
            Enabled = false;
            Text = "int2DDS Packet Lab · 종료 중";
            await Task.Run(() => engine.Close());
            FormClosing -= Shutdown;
            Close();
        }
    }
}
