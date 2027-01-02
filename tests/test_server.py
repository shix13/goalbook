"""Integration tests: python3 tests/test_server.py"""
import json, pathlib, socket, subprocess, sys, tempfile, time, urllib.request, urllib.error, unittest
APP = pathlib.Path(__file__).resolve().parents[1] / "app"

class Integration(unittest.TestCase):
    def setUp(self):
        self.key = None
        self.tmp = tempfile.TemporaryDirectory()
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            self.port = sock.getsockname()[1]
        self.url = f"http://127.0.0.1:{self.port}"
        self.start()
    def start(self):
        self.proc = subprocess.Popen([sys.executable,str(APP/"server.py"),"--port",str(self.port),"--data",self.tmp.name],stdout=subprocess.DEVNULL,stderr=subprocess.PIPE)
        for _ in range(100):
            try:
                if self.req("/api/health")[0] == 200:return self.sign_in()
            except OSError:time.sleep(.04)
        raise RuntimeError("server failed: "+str(self.proc.poll()))
    def sign_in(self):
        self.key = None
        code,raw,_=self.req("/api/pin/setup",{"pin":"482915","minutes":5})
        if code==409:code,raw,_=self.req("/api/pin/unlock",{"pin":"482915"})
        answer=json.loads(raw)
        self.key=answer["key"]
        self.recovery=answer.get("recovery",getattr(self,"recovery",None))
    def stop(self):
        self.proc.terminate()
        self.proc.wait(timeout=5)
        self.proc.stderr.close()
    def tearDown(self):
        self.stop()
        self.tmp.cleanup()
    def req(self, path, body=None, headers=None):
        h = {"Content-Type":"application/json","X-Goal-Tracker":"1"} if body is not None else {}
        if self.key:h["X-Goal-Key"]=self.key
        h.update(headers or {})
        req = urllib.request.Request(self.url+path, data=json.dumps(body).encode() if body is not None else None, headers=h)
        try:
            with urllib.request.urlopen(req,timeout=5) as res:
                return res.status,res.read(),dict(res.headers)
        except urllib.error.HTTPError as e:
            return e.code,e.read(),dict(e.headers)
    def test_sync_checkpoint(self):
        read = {"year":2027, "read":True}
        self.assertEqual(self.req("/api/sync", read, {"X-Goal-Key":"invalid"})[0], 401)
        self.assertEqual(self.req("/api/sync", dict(read, year=2028))[0], 403)
        self.assertEqual(json.loads(self.req("/api/sync", read)[1]), {})
        current = json.loads(self.req("/api/state")[1])
        state = current["state"]
        state["goals"][0]["done"] = True
        update = dict(year=2027, uid="account", base=state, state=state, revision=current["revision"])
        self.assertEqual(self.req("/api/sync", dict(update, revision=-1))[0], 409)
        self.assertEqual(self.req("/api/sync", dict(update, state={}))[0], 400)
        self.assertEqual(self.req("/api/sync", update)[0], 200)
        self.assertEqual(self.req("/api/sync", update)[0], 409)
        self.stop()
        self.start()
        checkpoint = json.loads(self.req("/api/sync", read)[1])
        self.assertEqual(checkpoint["uid"], "account")
        self.assertTrue(checkpoint["base"]["goals"][0]["done"])
        self.assertTrue(json.loads(self.req("/api/state")[1])["state"]["goals"][0]["done"])

    def test_round_trip_and_security(self):
        status, raw, h=self.req("/")
        self.assertEqual(status,200)
        self.assertIn(b"Goalbook",raw)
        self.assertIn("default-src 'self'",h["Content-Security-Policy"])
        for path in ("/app.js","/style.css","/icon.png"):self.assertEqual(self.req(path)[0],200)
        self.assertEqual(self.req("/seed.json")[0],404)
        self.assertEqual(self.req("/api/state",headers={"Host":"evil.test"})[0],403)
        self.assertEqual(self.req("/api/state",headers={"Origin":"https://evil.test"})[0],403)
        data=json.loads(self.req("/api/state")[1])
        self.assertEqual(len(data["state"]["goals"]),71)  # the example plan
        data["state"]["goals"][0]["done"]=True
        data["state"]["notes"]["01"]="January win"
        data["state"]["finances"]["01"]={"income":100000,"saved":30000,"netWorth":450000}
        self.assertEqual(self.req("/api/state",data,{"X-Goal-Tracker":"invalid"})[0],403)
        self.assertEqual(self.req("/api/state",data,{"Origin":"https://evil.test"})[0],403)
        status, raw, _=self.req("/api/state",data)
        self.assertEqual(status,200)
        self.assertEqual(json.loads(raw)["revision"],1)
        self.assertEqual(self.req("/api/state",data)[0],409)
        self.stop()
        self.start()
        restored=json.loads(self.req("/api/state")[1])
        self.assertEqual(restored["state"],data["state"])
        self.assertEqual(restored["revision"],1)
        restored["state"]["goals"][0]["id"] = restored["state"]["goals"][1]["id"]
        self.assertEqual(self.req("/api/state",restored)[0],400)
        self.assertEqual(json.loads(self.req("/api/state")[1])["revision"],1)
        if sys.platform != "win32":  # POSIX permission bits
            self.assertEqual(pathlib.Path(self.tmp.name,"tracker.json").stat().st_mode & 0o777,0o600)
    def post_first_change(self):
        data=json.loads(self.req("/api/state")[1])
        data["state"]["goals"][0]["done"]=True
        self.assertEqual(self.req("/api/state",data)[0],200)
        return data
    def test_every_asset_is_served(self):
        sys.dont_write_bytecode=True
        sys.path.insert(0,str(APP))
        import server
        for path in server.ASSETS:self.assertEqual(self.req(path)[0],200,path)
        for path in ("/../server.py","/fonts/../server.py","/api/backup?name=../tracker.json"):
            self.assertEqual(self.req(path)[0],404,path)
    def test_snapshots(self):
        self.post_first_change()
        data=json.loads(self.req("/api/state")[1])
        self.assertEqual(self.req("/api/state",{**data,"replace":True})[0],200)
        names=[b["name"] for b in json.loads(self.req("/api/backups")[1])["backups"]]
        self.assertEqual(sorted(n.split("-")[0] for n in names),["daily","replace"])
        daily=next(n for n in names if n.startswith("daily"))
        self.assertFalse(json.loads(self.req("/api/backup?name="+daily)[1])["state"]["goals"][0]["done"])
    def test_recovers_damaged_file(self):
        self.post_first_change()
        self.stop()
        pathlib.Path(self.tmp.name,"tracker.json").write_text('{"cut off')
        self.start()
        data=json.loads(self.req("/api/state")[1])
        self.assertEqual(len(data["state"]["goals"]),71)  # the example plan
        self.assertTrue(data["recovered"])
        self.assertEqual(len(list(pathlib.Path(self.tmp.name).glob("tracker.damaged-*"))),1)
    def test_unreadable_without_backup_is_left_untouched(self):
        self.stop()
        target=pathlib.Path(self.tmp.name,"tracker.json")
        pathlib.Path(self.tmp.name,"tracker.prev.json").unlink()
        target.write_text("damaged")
        self.start()
        code,raw,_=self.req("/api/state")
        self.assertEqual((code,json.loads(raw)["restorable"]),(503,True))
        self.assertEqual(target.read_text(),"damaged")
        seed=json.loads(pathlib.Path(__file__).with_name("seed.json").read_text(encoding="utf-8"))
        self.assertEqual(self.req("/api/state",{"revision":0,"state":seed})[0],503)
        self.assertEqual(self.req("/api/state",{"revision":0,"state":seed,"replace":True})[0],200)
        self.assertEqual(self.req("/api/state")[0],200)
    def test_rejects_bad_input(self):
        data=json.loads(self.req("/api/state")[1])
        self.assertEqual(self.req("/api/state",{**data,"revision":False})[0],400)
        self.assertEqual(self.req("/api/state",[])[0],400)
        for key,value in (("target",-1),("progress","4"),("focus",1),("unit","x"*21),("target",float("nan"))):
            bad=json.loads(json.dumps(data));bad["state"]["goals"][0][key]=value
            self.assertEqual(self.req("/api/state",bad)[0],400,key)
    def test_plan_update(self):
        self.stop()
        seed=json.loads(pathlib.Path(__file__).with_name("plan1.json").read_text(encoding="utf-8"))
        by={g["id"]:g for g in seed["goals"]}
        by["goal-002"]["text"]="My own salary wording"
        by["goal-015"]["progress"]=3
        by["goal-040"]["done"]=True
        seed["notes"]["01"]="keep me"
        target=pathlib.Path(self.tmp.name,"tracker.json")
        target.write_text(json.dumps({"revision":7,"state":seed}),encoding="utf-8")
        self.start()
        data=json.loads(self.req("/api/state")[1])
        now={g["id"]:g for g in data["state"]["goals"]}
        self.assertEqual((data["revision"],len(now),data["state"]["notes"]["01"]),(8,12,"keep me"))
        self.assertEqual(now["goal-002"]["text"],"My own salary wording")
        self.assertTrue(now["goal-040"]["done"] and now["goal-067"]["done"])
        self.assertEqual((now["goal-109"]["progress"],now["goal-109"]["done"]),(1,False))
        self.assertEqual(now["goal-178"]["completes"],["goal-014","goal-016"])
        self.assertEqual(len(list(pathlib.Path(self.tmp.name,"backups").glob("upgrade-*"))),1)
        self.stop()
        self.start()
        self.assertEqual(json.loads(self.req("/api/state")[1]),data)
    def post_raw(self, path, body, kind):
        req=urllib.request.Request(self.url+path,data=body,headers={"Content-Type":kind,"X-Goal-Tracker":"1","X-Goal-Key":self.key or ""})
        try:
            with urllib.request.urlopen(req,timeout=8) as res:return res.status,res.read()
        except urllib.error.HTTPError as e:return e.code,e.read()
    def test_photos_and_zip_backup(self):
        photo=b"\xff\xd8\xffjust a test\xff\xd9"
        self.assertEqual(self.post_raw("/api/photo",b"<svg onload=alert(1)>","image/jpeg")[0],400)
        code,raw=self.post_raw("/api/photo",photo,"image/jpeg")
        self.assertEqual(code,200)
        key=json.loads(raw)["id"]
        self.assertEqual(self.req("/photos/%s.jpg"%key)[1],photo)
        self.assertEqual(self.req("/photos/../tracker.json")[0],404)
        data=json.loads(self.req("/api/state")[1])
        data["state"]["photos"]={"01":[{"id":key,"caption":"hi"}]}
        self.assertEqual(self.req("/api/state",data)[0],200)
        packed=self.export()
        code,raw=self.post_raw("/api/unpack",packed,"application/zip")
        found=json.loads(raw)
        self.assertEqual((found["photos"],found["missing"],found["years"][0]["year"]),(1,0,2027))
        stored=pathlib.Path(self.tmp.name,"photos",key+".jpg")
        stored.write_bytes(b"")
        self.assertEqual(self.req("/api/restore",{"token":found["token"]})[0],200)
        self.assertEqual(stored.read_bytes(),photo)
        self.assertEqual(json.loads(self.req("/api/state")[1])["state"],data["state"])
        self.assertEqual(self.post_raw("/api/unpack",b"not a zip","application/zip")[0],400)
        data=json.loads(self.req("/api/state")[1])
        data["state"]["photos"]={"01":[{"id":"../../etc/passwd"}]}
        self.assertEqual(self.req("/api/state",data)[0],400)
    def export(self):
        ticket=json.loads(self.req("/api/export/check")[1])["ticket"]
        return self.req("/api/export?ticket="+ticket,headers={"X-Goal-Key":""})[1]
    def test_pin_guards_everything(self):
        sys.dont_write_bytecode=True
        sys.path.insert(0,str(APP))
        import server
        key,self.key=self.key,None
        gets=["/api/state","/api/revision","/api/backups","/api/backup?name=daily-1.json","/api/export","/api/export/check","/api/photos/removed",
              "/api/phone","/photos/%s.jpg"%("a"*32),"/videos/2027-01","/videos/2027-01?draft=1","/anything"]
        for path in gets:self.assertEqual(self.req(path)[0],401,path)
        for path in set(server.OTHER_POSTS)-server.OPEN_POSTS|{"/api/state","/api/video"}:self.assertEqual(self.req(path,{})[0],401,path)
        self.assertEqual(self.req("/api/state",headers={"X-Goal-Key":"guess"})[0],401)
        self.assertEqual(self.req("/api/pin/setup",{"pin":"739164"})[0],409)
        media=json.loads(self.req("/api/pin",headers={"X-Goal-Key":key})[1])["media"]
        self.assertEqual(self.req("/photos/%s.jpg?k=%s"%("a"*32,media))[0],404)
        self.assertEqual(self.req("/api/state?k="+media)[0],401)
        self.assertEqual(self.req("/api/state",headers={"X-Goal-Key":media})[0],401)
        self.key=key
        ticket=json.loads(self.req("/api/export/check")[1])["ticket"]
        self.key=None
        self.assertEqual(self.req("/api/export?ticket="+ticket)[0],200)
        self.assertEqual(self.req("/api/export?ticket="+ticket)[0],401)
        saved=pathlib.Path(self.tmp.name,"pin.json")
        self.assertNotIn("482915",saved.read_text())
        if sys.platform != "win32":  # POSIX permission bits
            self.assertEqual(saved.stat().st_mode&0o777,0o600)
        for _ in range(4):self.assertEqual(self.req("/api/pin/unlock",{"pin":"000001"})[0],403)
        self.assertEqual(self.req("/api/pin/unlock",{"pin":"000001"})[0],429)
        self.assertEqual(self.req("/api/pin/unlock",{"pin":"482915"})[0],429)
        self.assertEqual(self.req("/api/state",headers={"X-Goal-Key":key})[0],200)
        self.assertEqual(self.req("/api/pin/lock",{"everywhere":True},{"X-Goal-Key":key})[0],200)
        self.assertEqual(self.req("/api/state",headers={"X-Goal-Key":key})[0],401)
    def test_accounts(self):
        good=[{"id":"a","name":"GCash","amount":12.5},{"id":"b","name":"Savings","provider":"BPI","amount":30,"color":"blue"}]
        for value,code in (({"00":{"cash":good,"expenses":good,"income":good,"added":good},"09":{"invested":good,"added":[dict(good[0],amount=-1)]}},200),
                           ({"01":{"cash":[dict(good[0],color="bad")]}},400),({"01":{"cash":[dict(good[0],provider=5)]}},400),({"00":{"added":[dict(good[0],amount=-1)]}},400),
                           ({"13":{"cash":good}},400),({"01":{"gold":good}},400),({"01":{"cash":good+good}},400),
                           ({"01":{"debt":[{"id":"a","name":"Card","amount":-1}]}},400),({"01":{"cash":[{"id":"a","name":" ","amount":1}]}},400),({"01":{"cash":[{"id":"a","name":"x","amount":"5"}]}},400)):
            now=json.loads(self.req("/api/state")[1]);now["state"]["accounts"]=value
            self.assertEqual(self.req("/api/state",{"revision":now["revision"],"state":now["state"]})[0],code,value)
        self.assertEqual(json.loads(self.req("/api/state")[1])["state"]["accounts"]["00"]["cash"],good)
        self.assertIn("version",json.loads(self.req("/api/revision")[1]))

    def test_country_setting(self):
        for value,code in (("DE",200),("de",400),(5,400),("GER",400)):
            now=json.loads(self.req("/api/state")[1]);now["state"].setdefault("settings",{})["country"]=value
            self.assertEqual(self.req("/api/state",{"revision":now["revision"],"state":now["state"]})[0],code,value)

    def test_older_pin_lengths_still_open(self):
        sys.dont_write_bytecode=True
        sys.path.insert(0,str(APP))
        import pin
        with tempfile.TemporaryDirectory() as folder:
            lock=pin.Lock(pathlib.Path(folder,"pin.json"))
            lock.create("482915",5,"laptop")
            self.assertTrue(lock.status(None)["six"])
            for old in ("4829","48291573"):  # as a version before 2.9 saved it
                record=json.loads(lock.path.read_text());record.pop("six",None)
                record["hash"]=pin.hashed(old,record["salt"],record["rounds"]);lock.path.write_text(json.dumps(record))
                self.assertFalse(lock.status(None)["six"])
                with self.assertRaises(pin.PinError):lock.unlock("111111","laptop")
                answer=lock.unlock(old,"laptop")
                self.assertFalse(answer["six"])
            session=lock.find(answer["key"],"laptop")
            with self.assertRaises(pin.PinError):lock.change(old,"7391",5,session)
            lock.change(old,"739164",5,session)
            self.assertTrue(lock.status(None)["six"])
            record=json.loads(lock.path.read_text());record.pop("six");lock.path.write_text(json.dumps(record))
            self.assertTrue(lock.unlock("739164","laptop")["six"])  # a 6-digit one from before is recognised
            self.assertTrue(lock.status(None)["six"])

    def test_pin_change_idle_and_reset(self):
        sys.dont_write_bytecode=True
        sys.path.insert(0,str(APP))
        import pin
        with tempfile.TemporaryDirectory() as folder:
            lock=pin.Lock(pathlib.Path(folder,"pin.json"))
            for bad in ("123","1234","4829","48291","4829153","000000","987654","12a456",None):
                with self.assertRaises(pin.PinError):lock.create(bad,5,"laptop")
            one,two=lock.create("482915",1,"laptop"),lock.unlock("482915","laptop")
            session=lock.find(one["key"],"laptop")
            self.assertIsNone(lock.find(one["key"],"phone:x"))
            with self.assertRaises(pin.PinError):lock.change("","",30,session)
            lock.change("482915","739164",1,session)
            self.assertIsNone(lock.find(two["key"],"laptop"))
            self.assertIs(lock.find(one["key"],"laptop"),session)
            session.seen-=60+pin.SLACK+1
            self.assertIsNone(lock.find(one["key"],"laptop"))
            self.assertIs(lock.find(one["key"],"laptop",closing=True),session)
            again=lock.unlock("739164","laptop")
            lock.path.write_text("{broken")
            self.assertEqual((lock.status(None)["state"],lock.find(again["key"],"laptop")),("damaged",None))
            lock.path.unlink()
            self.assertEqual((lock.status(None)["state"],lock.find(again["key"],"laptop")),("new",None))
    def test_no_email_or_outside_connections(self):
        for path in ("/api/agent","/inbox.js","/agent.py","/mailbox_reader.py"):
            self.assertEqual(self.req(path)[0],404,path)
        for path in ("/api/agent/run","/api/mail/list","/api/mail/read","/api/mail/paste"):
            self.assertEqual(self.req(path,{})[0],404,path)
        import ast
        banned={"imaplib","poplib","smtplib","email","subprocess","socket","ssl","urllib.request","http.client","webbrowser","ftplib"}
        for source in APP.glob("*.py"):
            # Phone access alone needs TLS, plus two local tools: openssl and ifconfig/ip.
            forbidden=banned-({"ssl","subprocess","socket"} if source.name=="phone.py" else set())
            for node in ast.walk(ast.parse(source.read_text(encoding="utf-8"))):
                names=[a.name for a in node.names] if isinstance(node,ast.Import) else [node.module] if isinstance(node,ast.ImportFrom) else []
                self.assertFalse(forbidden.intersection(names),source.name)
    def test_recovery_code(self):
        code=self.recovery
        self.assertRegex(code,r"^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$")
        stored=(pathlib.Path(self.tmp.name)/"pin.json").read_text()
        self.assertNotIn(code.replace("-",""),stored)  # only a hash is kept
        self.key=None
        self.assertEqual(json.loads(self.req("/api/pin")[1])["recovery"],True)
        self.assertEqual(self.req("/api/pin/recover",{"code":code,"pin":"1234"})[0],400)  # a weak new PIN costs no try
        self.assertEqual(self.req("/api/pin/recover",{"code":"AAAA-AAAA-AAAA","pin":"739164"})[0],403)
        status,raw,_=self.req("/api/pin/recover",{"code":code.lower().replace("-"," "),"pin":"739164"})
        self.assertEqual(status,200)
        answer=json.loads(raw)
        self.assertNotEqual(answer["recovery"],code)
        self.assertEqual(self.req("/api/pin/recover",{"code":code,"pin":"846271"})[0],403)  # each code works once
        self.assertEqual(self.req("/api/pin/unlock",{"pin":"482915"})[0],403)  # the old PIN is gone
        self.key=json.loads(self.req("/api/pin/unlock",{"pin":"739164"})[1])["key"]
        self.assertEqual(self.req("/api/pin/recovery",{"current":"000000"})[0],403)
        status,raw,_=self.req("/api/pin/recovery",{"current":"739164"})
        self.assertEqual(status,200)
        self.assertNotEqual(json.loads(raw)["recovery"],answer["recovery"])
        self.key=None
        for _ in range(4):self.req("/api/pin/recover",{"code":"AAAA-AAAA-AAAA","pin":"739164"})
        self.assertEqual(self.req("/api/pin/recover",{"code":"AAAA-AAAA-AAAA","pin":"739164"})[0],429)  # shares the wrong-PIN waits
    def test_welcome_and_profile(self):
        data=json.loads(self.req("/api/state")[1])
        self.assertIs(data["state"]["settings"]["welcome"],True)
        sys.dont_write_bytecode=True
        sys.path.insert(0,str(APP))
        import server
        state=json.loads(json.dumps(data["state"]))
        state["settings"].update(name="Ana",currency="EUR",welcome=False)
        self.assertEqual(server.validate(state)["settings"]["currency"],"EUR")
        for bad in ({"currency":"euro"},{"name":"x"*41},{"welcome":"yes"},{"name":5}):
            wrong=json.loads(json.dumps(state));wrong["settings"].update(bad)
            with self.assertRaises(ValueError):server.validate(wrong)
    def test_daily_and_weeks(self):
        data=json.loads(self.req("/api/state")[1])
        self.assertEqual(len(data["state"]["daily"]["habits"]),3)  # the example plan's
        sys.dont_write_bytecode=True
        sys.path.insert(0,str(APP))
        import server, years
        state=json.loads(json.dumps(data["state"]))
        state["daily"]["days"]={"2027-03-14":{"ex-d1":True}}
        state["weeks"]={"2027-03-14":{"top1":"Ship it","done1":True,"wins":"Good week","rating":4,"checked":True}}
        self.assertEqual(self.req("/api/state",{"revision":data["revision"],"state":state})[0],200)
        for bad in ({"weeks":{"2027-03-13":{}}},{"weeks":{"2027-03-14":{"rating":6}}},{"weeks":{"2027-03-14":{"other":1}}},
                    {"daily":{"habits":[{"id":"a","text":""}],"days":{}}},{"daily":{"habits":[],"days":{"2031-01-01":{}}}},
                    {"daily":{"habits":[],"days":{"2027-03-14":{"a":False}}}}):
            wrong=json.loads(json.dumps(state));wrong.update(bad)
            with self.assertRaises(ValueError):server.validate(wrong)
        new=years.next_year(state,[],[])
        self.assertEqual((len(new["daily"]["habits"]),new["daily"]["days"]),(3,{}))
        self.assertNotIn("weeks",new)
    def test_pet(self):
        data=json.loads(self.req("/api/state")[1])
        sys.dont_write_bytecode=True
        sys.path.insert(0,str(APP))
        import server, years
        state=json.loads(json.dumps(data["state"]))
        state["pet"]={"kind":"lizard","name":"Ziggy","adopted":"2027-03-01","days":{"2027-03-14":{"goal":True,"reflect":True,"fed":3},"2027-03-15":{"fed":1}}}
        self.assertEqual(self.req("/api/state",{"revision":data["revision"],"state":state})[0],200)
        for bad in ({"kind":"dragon"},{"name":"x"*31},{"days":{"2027-03-14":{"fed":4}}},{"days":{"2027-03-14":{"other":True}}},{"past":-1}):
            wrong=json.loads(json.dumps(state));wrong["pet"].update(bad)
            with self.assertRaises(ValueError):server.validate(wrong)
        new=server.validate(years.next_year(state,[],[]))
        self.assertEqual(new["pet"],{"kind":"lizard","name":"Ziggy","adopted":"2027-03-01","past":4,"days":{}})
    def test_years(self):
        data=json.loads(self.req("/api/state")[1])
        self.assertEqual((data["year"],data["years"]),(2027,[2027]))
        self.assertEqual(self.req("/api/state?year=2028")[0],404)
        sys.dont_write_bytecode=True
        sys.path.insert(0,str(APP))
        import datetime, server, years
        state=json.loads(json.dumps(data["state"]))
        state["finances"]={"03":{"emergencyFund":90000},"11":{"emergencyFund":150000}}
        state["settings"]={"expenses":40000}
        new=server.validate(years.next_year(state,["Make time to read."],["ex-003"]))
        self.assertEqual((new["year"],len(new["goals"]),new["settings"]),(2028,13,{"expenses":40000}))
        self.assertFalse(new["notes"] or new["finances"])
        with tempfile.TemporaryDirectory() as folder:
            library=server.Library(pathlib.Path(folder))
            ask={"year":2027,"revision":0,"habits":["Make time to read."],"goals":[]}
            real=server.today
            try:
                server.today=lambda:datetime.date(2027,11,30)
                self.assertEqual(library.start(ask)[0],400)
                server.today=lambda:datetime.date(2027,12,1)
                self.assertEqual(library.start({**ask,"revision":9})[0],409)
                self.assertEqual(library.start(ask),(200,{"year":2028}))
                self.assertEqual(library.start(ask)[0],409)
                self.assertEqual(library.current(),2027)
                server.today=lambda:datetime.date(2028,1,1)
                self.assertEqual(library.current(),2028)
                with self.assertRaises(ValueError):library.stores[2028].own(state)
            finally:
                server.today=real
                for store in library.stores.values():store.guard.close()
            again=server.Library(pathlib.Path(folder))
            self.assertEqual(sorted(again.stores),[2027,2028])
            for store in again.stores.values():store.guard.close()
    def test_writes_refuse_other_sites(self):
        for path in ("/api/photo","/api/unpack","/api/year/start"):
            self.assertEqual(self.req(path,{},{"Origin":"https://evil.test"})[0],403)
            self.assertEqual(self.req(path,{},{"X-Goal-Tracker":"no"})[0],403)
    def test_phone_access(self):
        status=json.loads(self.req("/api/phone")[1])
        self.assertFalse(status["on"])
        self.assertEqual(self.req("/api/phone/start",{"scope":"everything"})[0],400)
        self.assertEqual(self.req("/api/phone/start",{"scope":"photos","address":"0.0.0.0"})[0],400)
        self.assertEqual(self.req("/api/phone/start",{"scope":"photos"},{"Origin":"https://evil.test"})[0],403)
        sys.dont_write_bytecode=True
        sys.path.insert(0,str(APP))
        import phone
        mac=("lo0: flags=8049<UP> mtu 16384\n\tinet 127.0.0.1 netmask 0xff000000\n"
             "utun4: flags=80d1<UP> mtu 1380\n\tinet 10.8.0.2 --> 10.8.0.1 netmask 0xffffffff\n"
             "bridge100: flags=8a63<UP> mtu 1500\n\tinet 192.168.64.1 netmask 0xffffff00\n"
             "en0: flags=8863<UP> mtu 1500\n\tinet6 fe80::1%en0 prefixlen 64\n\tinet 192.168.1.23 netmask 0xffffff00\n"
             "en5: flags=8863<UP> mtu 1500\n\tinet 169.254.4.4 netmask 0xffff0000\n")
        self.assertEqual(phone.parse_interfaces(mac),["192.168.1.23","192.168.64.1"])
        self.assertEqual(phone.parse_interfaces("2: wlan0    inet 172.20.10.2/28 brd x\n3: eth0    inet 8.8.8.8/24"),["172.20.10.2"])
        access=phone.PhoneAccess(pathlib.Path(self.tmp.name,"phone"),None,None)
        access.listener,access.scope,access.deadline=object(),"photos",time.time()+60
        access.arm()
        token,code=access.token,access.code
        wrong="000000" if code!="000000" else "111111"
        for _ in range(phone.CODE_TRIES):self.assertIsNone(access.pair({"code":wrong},""))
        self.assertIsNone(access.pair({"code":code},""))
        session=access.pair({"token":token},"iPhone")
        self.assertTrue(session)
        self.assertIsNone(access.pair({"token":token},""))
        cookie=phone.COOKIE+"="+session
        self.assertEqual(access.allowed(cookie),"photos")
        self.assertIsNone(access.allowed(phone.COOKIE+"=\u00e9"))
        access.deadline=time.time()-1
        self.assertIsNone(access.allowed(cookie))
        access.listener=None
    def test_missing_file_never_becomes_a_blank_plan(self):
        self.post_first_change()
        self.stop()
        for name in ("tracker.json","tracker.prev.json"):pathlib.Path(self.tmp.name,name).unlink()
        self.start()
        data=json.loads(self.req("/api/state")[1])
        self.assertTrue(data["recovered"])
        self.stop()
        self.start()
        self.assertTrue(json.loads(self.req("/api/state")[1])["recovered"])
        self.assertEqual(self.req("/api/notice/dismiss",{"year":2027})[0],200)
        self.assertFalse(json.loads(self.req("/api/state")[1])["recovered"])
    def test_newer_data_is_left_untouched(self):
        self.post_first_change()
        self.stop()
        target=pathlib.Path(self.tmp.name,"tracker.json")
        saved=json.loads(target.read_text(encoding="utf-8"))
        saved["format"]=99
        target.write_text(json.dumps(saved),encoding="utf-8")
        before=target.read_bytes()
        self.start()
        self.assertEqual(self.req("/api/state")[0],503)
        self.assertEqual(target.read_bytes(),before)
    def test_saves_are_identified(self):
        data=json.loads(self.req("/api/state")[1])
        self.assertEqual(self.req("/api/state",{**data,"save":"abc123"})[0],200)
        self.assertIn("abc123",json.loads(self.req("/api/state")[1])["saves"])
        self.assertEqual(self.req("/api/state",{**data,"save":"<bad>"})[0],400)
    def box(self, kind, body=b""):
        return (len(body)+8).to_bytes(4,"big")+kind+body
    def clip(self, text=b"one"):
        tags=self.box(b"udta",self.box(b"\xa9xyz",b"+14.5995+120.9842/"))
        return self.box(b"ftyp",b"isom\0\0\0\0")+self.box(b"moov",self.box(b"free")+tags)+self.box(b"mdat",text)
    def test_time_capsule(self):
        current = json.loads(self.req("/api/state")[1])
        state = current["state"]
        state["letters"] = {"2025": {"message":"Hello", "sent":True, "reply":"Hi"}}
        self.assertEqual(self.req("/api/state", dict(state=state,revision=current["revision"]))[0],200)
        self.assertEqual(json.loads(self.req("/api/state")[1])["state"]["letters"],state["letters"])
        slots = ["letter2025","reaction2025","12"]
        for slot in slots:
            self.assertEqual(self.post_raw("/api/video?year=2027&month="+slot,
                self.clip(slot.encode()),"application/octet-stream")[0],200)
        archive = self.export()
        for slot in slots:
            self.assertEqual(self.req("/api/video/remove",{"year":2027,"month":slot})[0],200)
        found = json.loads(self.post_raw("/api/unpack",archive,"application/zip")[1])
        self.assertEqual(found["videos"],3)
        self.assertEqual(self.req("/api/restore",{"token":found["token"]})[0],200)
        for slot in slots:
            self.assertIn(slot.encode(), self.req("/videos/2027-"+slot)[1])

    def test_videos(self):
        post=lambda body,month="01",year="2027":self.post_raw("/api/video?year=%s&month=%s"%(year,month),body,"application/octet-stream")
        self.assertEqual(post(self.clip())[0],200)
        code,stored,_=self.req("/videos/2027-01")
        self.assertEqual((code,len(stored)),(200,len(self.clip())))
        self.assertNotIn(b"14.5995",stored)
        for asked,want in (("bytes=0-1",stored[:2]),("bytes=4-",stored[4:]),("bytes=-3",stored[-3:])):
            code,part,_=self.req("/videos/2027-01",headers={"Range":asked})
            self.assertEqual((code,part),(206,want),asked)
        self.assertEqual(self.req("/videos/2027-01",headers={"Range":"bytes=99999-"})[0],416)
        for body,month,year in ((b"<html>not a video</html>","02","2027"),(self.clip()[:-2],"02","2027"),(self.clip(),"13","2027"),(self.clip(),"01","2031"),(self.clip(),"../x","2027")):
            self.assertEqual(post(body,month,year)[0],400)
        self.assertEqual(list(json.loads(self.req("/api/revision")[1])["videos"]),["01"])
        old=json.loads(post(self.clip(b"two"))[1])["replaced"]
        self.assertIn(b"two",self.req("/videos/2027-01")[1])
        self.assertEqual(self.req("/api/video/undo",{"year":2027,"month":"01","undo":old})[0],200)
        self.assertEqual(self.req("/videos/2027-01")[1],stored)
        self.assertEqual(self.req("/api/video/undo",{"year":2027,"month":"01","undo":"../../tracker.json"})[0],400)
        packed=self.export()
        self.assertEqual(self.req("/api/video/remove",{"year":2027,"month":"01"})[0],200)
        self.assertEqual(self.req("/videos/2027-01")[0],404)
        found=json.loads(self.post_raw("/api/unpack",packed,"application/zip")[1])
        self.assertEqual((found["videos"],found["damagedVideos"]),(1,0))
        self.assertEqual(self.req("/api/restore",{"token":found["token"]})[0],200)
        self.assertEqual(self.req("/videos/2027-01")[1],stored)
    def test_inconsistent_backup_is_rejected(self):
        import io, zipfile
        state = json.loads(self.req("/api/state")[1])["state"]
        data = io.BytesIO()
        with zipfile.ZipFile(data, "w") as archive:
            archive.writestr("goalbook.json", json.dumps(state))
            archive.writestr("years/2027.json", json.dumps(dict(state, notes={"01": "different"})))
        self.assertEqual(self.post_raw("/api/unpack", data.getvalue(), "application/zip")[0], 400)
        self.assertEqual(json.loads(self.req("/api/state")[1])["state"], state)

    def test_restore_rolls_back_after_late_failure(self):
        import io, os
        from unittest.mock import patch
        sys.path.insert(0, str(APP))
        import server, years
        with tempfile.TemporaryDirectory() as folder:
            root = pathlib.Path(folder)
            library = server.Library(root)
            first = library.stores[2027]
            videos = library.photos.videos
            def record(key, content):
                clip = self.clip(content)
                videos.save(io.BytesIO(clip), len(clip), key)
            try:
                states = library.states()
                states[2028] = years.next_year(states[2027], [], [])
                for key in ("2027-01", "2027-02"):
                    record(key, b"archive")
                library.photos.pack(states, 2027, root / "export")
                raw = (root / "export").read_bytes()
                token = library.photos.receive(io.BytesIO(raw), len(raw))
                first.commit(dict(first.state, notes={"01": "keep this"}))
                before = first.path.read_bytes()
                for key in ("2027-01", "2027-02"):
                    record(key, b"current")
                first.problem = "Year unavailable"
                with self.assertRaisesRegex(ValueError, "Year unavailable"):
                    library.restore(token)
                self.assertIn(b"current", videos.current("2027-01").read_bytes())
                first.problem = None
                replace = os.replace
                def fail_second(source, target):
                    if pathlib.Path(source).name == "2027-02.mp4" and pathlib.Path(target).parent == videos.folder:
                        raise OSError("simulated write failure")
                    return replace(source, target)
                with patch.object(os, "replace", fail_second), self.assertRaisesRegex(OSError, "simulated"):
                    library.restore(token)
                self.assertEqual(first.path.read_bytes(), before)
                self.assertEqual(first.state["notes"]["01"], "keep this")
                self.assertEqual(first.revision, 1)
                self.assertFalse((root / "years/2028/tracker.json").exists())
                self.assertNotIn(2028, library.stores)
                for key in ("2027-01", "2027-02"):
                    self.assertIn(b"current", videos.current(key).read_bytes())
                self.assertEqual(library.restore(token), [2027, 2028])
                self.assertIn(b"archive", videos.current("2027-02").read_bytes())
            finally:
                for store in library.stores.values():
                    store.guard.close()

    def test_money_fields(self):
        data=json.loads(self.req("/api/state")[1])
        data["state"]["settings"]={"cashStart":0,"fundStart":0,"investedStart":5,"debtStart":0,"investMonthly":0}
        data["state"]["finances"]={"01":{"income":9,"cash":4,"invested":5,"debt":0,"added":-2}}
        self.assertEqual(self.req("/api/state",data)[0],200)
        self.assertEqual(json.loads(self.req("/api/state")[1])["state"],data["state"])
    def test_investments_carry_into_next_year(self):
        sys.dont_write_bytecode=True
        sys.path.insert(0,str(APP))
        import server, years
        with tempfile.TemporaryDirectory() as folder:
            library=server.Library(pathlib.Path(folder))
            state=library.stores[2027].state
            state["settings"]={"investedStart":100000,"investMonthly":5000}
            state["finances"]={"03":{"invested":120000},"12":{"cash":40000}}
            self.assertEqual((library.carried(2028)["invested"],library.carried(2028)["cash"]),(165000,40000))
            following=server.validate(years.next_year(state,[],[]))
            self.assertNotIn("investedStart",following["settings"])
            library.stores[2027].guard.close()
    def test_single_writer(self):
        result=subprocess.run([sys.executable,str(APP/"server.py"),"--port","0","--data",self.tmp.name],stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=5)
        self.assertIn(b"Another Goalbook server",result.stderr)

if __name__=="__main__":unittest.main()
