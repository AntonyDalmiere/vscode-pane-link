import os
import unittest
import sys
import subprocess
from unittest.mock import patch
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import linux as api
from linux import C,Event,DeviceButton,X11,Bar,Access,follower

class ValueLib:
    def __init__(self): self.pos={1:150,2:150}
    def value_get_current_value(self,i,_): return self.pos[i]
    def value_get_minimum_value(self,i,_): return 50
    def value_get_maximum_value(self,i,_): return 450
    def value_set_current_value(self,i,v,_): self.pos[i]=v;return True
    def g_main_context_iteration(self,*args): return False
    def g_object_unref(self,*args): pass

class MockNode:
    def __init__(self,role=23,rect=None,children=(),bar=None):
        self.r,self.box,self.items,self.b=role,rect,children,bar
        self.visible=True
    def children(self): return iter(self.items)
    def role(self): return self.r
    def rect(self): return self.box
    def states(self,*s): return self.visible
    def bar(self): return self.b
    def pid(self): return os.getpid()

def automatic():
    h=Access.__new__(Access)
    h.lib=ValueLib()
    h.x=None
    h.window=MockNode(children=[MockNode(95,(i*301,0,300,400),[
        MockNode(48,(i*301+290,0,10,400),bar=Bar(h.lib,i+1))]) for i in [0,1]])
    h.root=MockNode(children=[MockNode(children=[h.window])])
    return h

class Connection:
    def __init__(self,button=4,x=101,y=100,window=123,synthetic=False):
        self.payload=DeviceButton()
        self.payload.detail=button
        self.payload.event=window
        self.payload.event_x=x
        self.payload.event_y=y
        self.sent=[]
        self.synthetic=synthetic
    def XSync(self,*args): pass
    def XPending(self,d): return 1
    def XNextEvent(self,d,ep):
        cookie=C.cast(ep,C.POINTER(Event)).contents.cookie
        cookie.type=35; cookie.extension=11; cookie.evtype=4; cookie.send_event=int(self.synthetic)
        cookie.data=C.addressof(self.payload)
    def XGetEventData(self,*args): return True
    def XFreeEventData(self,*args): pass
    def XGetGeometry(self,d,w,r,x,y,width,height,border,depth):
        C.cast(width,api.PU)[0]=1000
        C.cast(height,api.PU)[0]=600
        return True
    def XTranslateCoordinates(self,d,w,r,x,y,rx,ry,c):
        C.cast(rx,api.PI)[0]=x+10
        C.cast(ry,api.PI)[0]=y+20
        return True
    def XSendEvent(self,d,w,propagate,mask,ep):
        b=C.cast(ep,C.POINTER(Event)).contents.button
        self.sent.append((b.type,b.window,b.x,b.y,b.x_root,b.y_root,b.button))
        return 1
    def XFlush(self,d): pass

def helper(**opts):
    x=X11.__new__(X11)
    x.owner=123
    x.root=1
    x.d=None
    x.op=11
    x.focus=lambda:123
    x.pid=lambda w:os.getpid()
    x.pointer=lambda w:(101,100,0)
    x.boxes=[(0,0,200,200),(400,0,200,200)]
    x.points=[(100,100),(500,100)]
    x.x=Connection(**opts)
    return x

@patch.object(api,'EXE',sys.executable)
class Linux(unittest.TestCase):
    def test_owner(self):
        self.assertTrue(api.editor(os.getpid()))
        self.assertFalse(api.editor(-1))
    def test_wheel(self):
        x=helper()
        x.drain(False)
        self.assertEqual(x.x.sent,[(4,123,500,100,510,120,4),(5,123,500,100,510,120,4)])
    def test_reverse(self):
        x=helper(x=450,button=5)
        x.drain(False)
        self.assertEqual(x.x.sent[0],(4,123,100,100,110,120,5))
    def test_filters(self):
        for opts in ({'window':125},{'button':1},{'y':650},{'synthetic':True}):
            x=helper(**opts)
            x.drain(False)
            self.assertFalse(x.x.sent)
    def test_unfocused(self):
        x=helper()
        x.focus=lambda:456
        x.drain(False)
        self.assertFalse(x.x.sent)
    def test_discard(self):
        x=helper()
        x.drain(True)
        self.assertFalse(x.x.sent)
    def test_resized(self):
        x=helper()
        x.points[1]=(2000,2000)
        with self.assertRaises(RuntimeError): x.drain(False)
        self.assertFalse(x.x.sent)
    def test_edges(self):
        boxes=helper().boxes
        self.assertEqual(follower(boxes,199,0),1)
        self.assertEqual(follower(boxes,400,0),0)
        self.assertIsNone(follower(boxes,200,100))
        self.assertIsNone(follower(boxes,100,200))
    def test_bar(self):
        v=ValueLib()
        bar=Bar(v,1)
        self.assertEqual(bar.read(),25)
        bar.write(75)
        self.assertEqual(v.pos[1],350)
        with self.assertRaises(RuntimeError): bar.write(110)
    def test_atspi_commands(self):
        x=automatic()
        self.assertEqual(x.command('detect'),'boxes [[0, 0, 300, 400], [301, 0, 300, 400]]')
        self.assertEqual(x.command('pair 0 1'),'read 25.00000000 25.00000000 -1')
        x.command('set 0 42')
        self.assertEqual(x.command('read'),'read 42.00000000 25.00000000 -1')
        x.window.visible=False
        self.assertEqual(x.command('set 1 77'),'inactive')
        self.assertEqual(x.lib.pos[2],150)
    def test_rescan(self):
        x=automatic()
        x.command('detect')
        x.command('pair 0 1')
        x.window.items[0].box=(0,0,200,400)
        self.assertEqual(x.command('read'),'changed')
    def test_unavailable_bars(self):
        x=automatic()
        x.window.items[1].items=[]
        x.command('detect')
        with patch.dict(os.environ,DISPLAY=''):
            self.assertEqual(x.command('pair 0 1'),'waiting')
    def test_missing_documents(self):
        x=automatic()
        x.window.items[0].visible=False
        self.assertEqual(x.command('detect'),'boxes [[301, 0, 300, 400]]')
    def test_forced_percentage_never_listens_to_wheel(self):
        x=automatic()
        x.window.items[1].items=[]
        x.command('detect')
        with patch.dict(os.environ,DISPLAY=':7'), patch.object(api,'X11') as mock:
            self.assertEqual(x.command('pair 0 1 percentage'),'waiting')
            mock.assert_not_called()
    def test_forced_wheel_bypasses_bars(self):
        x=automatic()
        x.command('detect')
        with patch.dict(os.environ,DISPLAY=':7'), patch.object(api,'X11') as mock:
            mock.return_value.attach.return_value=True
            self.assertEqual(x.command('pair 0 1 wheel'),'wheel')
            mock.return_value.attach.assert_called_once()
    def test_wayland_explicit_wheel_reports_failure(self):
        x=automatic()
        x.command('detect')
        with patch.dict(os.environ,DISPLAY='',WAYLAND_DISPLAY='wayland-0'):
            with self.assertRaisesRegex(RuntimeError,'X11'):
                x.command('pair 0 1 wheel')
    def test_explicit_percentage_reads_bars(self):
        x=automatic()
        x.command('detect')
        self.assertEqual(x.command('pair 0 1 percentage'),'read 25.00000000 25.00000000 -1')
    def test_outsize_document_does_not_replace_viewport(self):
        x=automatic()
        x.window.box=(0,0,601,400)
        x.window.items.append(MockNode(82,(0,0,300,1200)))
        self.assertEqual(x.command('detect'),'boxes [[0, 0, 300, 400], [301, 0, 300, 400]]')
    def test_unknown_pid_needs_independent_validation(self):
        x=automatic()
        app=x.root.items[0]
        app.pid=lambda:0xffffffff
        with patch.object(api,'focused_editor_pid',return_value=None):
            self.assertEqual(x.command('detect'),'inactive')
        with patch.object(api,'focused_editor_pid',return_value=os.getpid()):
            self.assertTrue(x.command('detect').startswith('boxes ['))
            self.assertEqual(x.pid,os.getpid())
    def test_unrelated_pid_cannot_use_x11_fallback(self):
        x=automatic()
        x.root.items[0].pid=lambda:1
        with patch.object(api,'focused_editor_pid') as lookup:
            self.assertEqual(x.command('detect'),'inactive')
            lookup.assert_not_called()
    def test_x11_window_bounds_and_pid_must_both_match(self):
        x=helper()
        win=MockNode()
        win.rect=lambda coord:(10,20,1000,600)
        x.close=lambda:None
        with patch.dict(os.environ,DISPLAY=':7'), patch.object(api,'X11',return_value=x):
            self.assertEqual(api.focused_editor_pid(win),os.getpid())
            win.rect=lambda coord:(11,20,1000,600)
            self.assertIsNone(api.focused_editor_pid(win))
            x.pid=lambda w:1
            self.assertIsNone(api.focused_editor_pid(win))
    def test_native_lib_and_no_display(self):
        self.assertTrue(api.xlib().XQueryPointer)
        self.assertTrue(api.library().component_get_extents)
        child=subprocess.run(['/usr/bin/python3','-I','-u',api.__file__],input='detect\n',
          env=dict(os.environ,DISPLAY='',WAYLAND_DISPLAY=''),capture_output=True,timeout=5,text=True)
        self.assertEqual(child.returncode,0)
        self.assertTrue(child.stdout.startswith('error No graphical desktop session.'))
if __name__=='__main__': unittest.main()
