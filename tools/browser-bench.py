#!/usr/bin/env python3
"""Run the scroll benchmark in desktop Safari or Firefox through WebDriver."""
import json,urllib.request,sys,time
port,browser=sys.argv[1],sys.argv[2]
def req(path,obj=None,method=None):
 data=None if obj is None else json.dumps(obj).encode()
 r=urllib.request.Request(f'http://127.0.0.1:{port}'+path,data=data,method=method or ('POST' if obj is not None else 'GET'),headers={'Content-Type':'application/json'})
 return json.load(urllib.request.urlopen(r,timeout=20))
caps={'browserName':browser}
if browser=='firefox':caps['moz:firefoxOptions']={'args':['-width','1200','-height','957']}
s=req('/session',{'capabilities':{'alwaysMatch':caps}})['value']['sessionId']
try:
 req(f'/session/{s}/url',{'url':'http://127.0.0.1:8123/demo/index.html'})
 time.sleep(3)
 expr=open('tools/bench-scroll.js').read()
 # WebDriver executes a function body; return the expression's promise through execute_async.
 callback='const done=arguments[arguments.length-1]; Promise.resolve(('+expr+')).then(done,e=>done({error:String(e)}));'
 out=req(f'/session/{s}/execute/async',{'script':callback,'args':[]},method='POST')['value']
 print(browser,json.dumps(out))
finally:
 try:req(f'/session/{s}',method='DELETE')
 except Exception:pass
