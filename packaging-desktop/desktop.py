"""Small window for starting, reopening and stopping the local Goalbook server."""
import json
import queue
import updates
from pathlib import Path
import sys
import tempfile
import threading
import tkinter as tk
from tkinter import messagebox
import urllib.request
import webbrowser

if not getattr(sys, "frozen", False):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "app"))
import server

LOCAL = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def update_controls(window, data):
    preference = data.parent / "automatic-updates"
    enabled = tk.BooleanVar(value=preference.exists())
    label = tk.StringVar()
    results = queue.Queue()
    pending = None
    busy = False

    def download():
        try:
            results.put(updates.check(server.VERSION, data.parent / "updates"))
        except Exception as error:
            results.put(error)

    def poll():
        nonlocal busy, pending
        if results.empty():
            window.after(300, poll)
            return
        busy = False
        result = results.get()
        if not enabled.get():
            return
        if isinstance(result, Exception):
            label.set("Update unavailable. Your version is unchanged.")
        elif result:
            pending = result
            label.set(f"Version {result[0]} will install when you quit.")
        else:
            label.set("Your app is up to date.")

    def check():
        nonlocal busy
        if enabled.get() and not busy and not pending:
            busy = True
            label.set("Checking GitHub for updates…")
            threading.Thread(target=download, daemon=True).start()
            poll()

    def toggle():
        nonlocal pending
        try:
            if enabled.get():
                preference.touch(mode=0o600)
                check()
            else:
                preference.unlink(missing_ok=True)
                pending = None
                label.set("Automatic updates are off.")
        except OSError:
            enabled.set(preference.exists())
            label.set("Could not save your update preference.")

    tk.Checkbutton(window, text="Install updates from GitHub when I quit", variable=enabled,
                   command=toggle, bg="#073438", fg="white", selectcolor="#08675f",
                   activebackground="#073438", activeforeground="white").pack()
    tk.Label(window, textvariable=label, font=("Helvetica", 11), wraplength=310,
             bg="#073438", fg="#def4ea").pack(pady=(2, 14))

    def daily():
        check()
        window.after(86400000, daily)
    daily()
    return lambda: pending if enabled.get() else None


def run(window, data, testing):
    with server.Server(("127.0.0.1", 0 if testing else 18727), server.Handler) as http:
        http.library = server.Library(data)
        http.phone = server.phone.PhoneAccess(data / "phone", server.PhoneHandler, http.library)
        url = "http://127.0.0.1:%d/" % http.server_port
        worker = threading.Thread(target=http.serve_forever, daemon=True)
        worker.start()
        try:
            def show():
                if not webbrowser.open(url):
                    messagebox.showinfo("Open Goalbook", "Open this address in your browser:\n" + url)

            window.title("Goalbook " + server.VERSION)
            window.configure(bg="#073438")
            window.resizable(False, False)
            icon = tk.PhotoImage(file=str(server.APP / "icon.png"))
            logo = icon.subsample(16)
            if sys.platform != "darwin":
                window.iconphoto(True, logo)
            tk.Label(window, image=logo, bg="#073438").pack(pady=(24, 8))
            tk.Label(window, text="Goalbook", font=("Helvetica", 23, "bold"),
                     bg="#073438", fg="white").pack()
            tk.Label(window, text="Keep this window open while you plan.\nClosing it stops Goalbook on this computer.",
                     bg="#073438", fg="#def4ea", padx=30, pady=13).pack()
            tk.Button(window, text="Open in browser", command=show, width=20).pack(pady=5)
            tk.Label(window, text=url, bg="#073438", fg="#ffcf57").pack(pady=(4, 22))
            pending = update_controls(window, data)
            if testing:
                window.update()
                if pending() is not None:
                    raise RuntimeError("Unexpected automatic update")
                for name in server.PHONE_PAGE.values():
                    if not (server.APP / name).is_file():
                        raise RuntimeError("Missing phone resource: " + name)
                for name in ["api/health", ""] + server.FILES:
                    with LOCAL.open(url + name, timeout=5) as response:
                        raw = response.read()
                        if not raw or (name == "api/health" and json.loads(raw)["version"] != server.VERSION):
                            raise RuntimeError("Invalid packaged resource: " + name)
            else:
                window.after(200, show)
                window.protocol("WM_DELETE_WINDOW", window.quit)
                if sys.platform == "darwin":
                    window.createcommand("tk::mac::Quit", window.quit)
                window.mainloop()
                window.withdraw()
                return pending()
        finally:
            http.shutdown()
            worker.join()
            http.phone.stop()
            for store in http.library.stores.values():
                store.guard.close()


if __name__ == "__main__":
    root = tk.Tk()
    if "--smoke-test" in sys.argv:
        with tempfile.TemporaryDirectory() as folder:
            run(root, Path(folder), True)
        root.destroy()
    else:
        try:
            update = run(root, server.DEFAULT_DATA, False)
            if update:
                try:
                    updates.install(update)
                except Exception:
                    messagebox.showerror("Update did not finish", "Download the latest installer at https://shix13.github.io/goalbook/ and install it manually.")
        except (OSError, SystemExit) as error:
            root.withdraw()
            messagebox.showerror("Goalbook could not start",
                                 "Close any other copy of Goalbook and try again.\n\n" + str(error))
