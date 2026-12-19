"""Pane Link desktop bridge. X Input is selected on one VS Code window only."""
import ctypes as C
import math
import json
import time
import os
import sys
from collections import deque

I, U, L, W, V = C.c_int, C.c_uint, C.c_long, C.c_ulong, C.c_void_p
PI, PW, PU = C.POINTER(I), C.POINTER(W), C.POINTER(U)
EXE = os.environ.get('PANE_LINK_EXE','')

def editor(pid):
    try:
        return pid > 1 and os.path.samefile('/proc/%d/exe' % pid, EXE)
    except OSError:
        return False

def follower(boxes,x,y):
    inside=[i for i,(l,t,w,h) in enumerate(boxes) if l<=x<l+w and t<=y<t+h]
    return 1-inside[0] if len(inside)==1 else None

class XIEventMask(C.Structure):
    _fields_=[('deviceid',I),('mask_len',I),('mask',C.POINTER(C.c_ubyte))]
class Cookie(C.Structure):
    _fields_=[('type',I),('serial',W),('send_event',I),('display',V),
              ('extension',I),('evtype',I),('cookie',U),('data',V)]
class DeviceButton(C.Structure):
    # Initial part of XIDeviceEvent, ending at flags.
    _fields_=Cookie._fields_[:6]+[('time',W),('deviceid',I),('sourceid',I),('detail',I),
        ('root',W),('event',W),('child',W),('root_x',C.c_double),('root_y',C.c_double),
        ('event_x',C.c_double),('event_y',C.c_double),('flags',I)]
class Button(C.Structure):
    _fields_=Cookie._fields_[:4]+[('window',W),('root',W),('subwindow',W),('time',W),
        ('x',I),('y',I),('x_root',I),('y_root',I),('state',U),('button',U),('same_screen',I)]
class Event(C.Union):
    _fields_=[('cookie',Cookie),('button',Button),('pad',L*24)]

def proto(lib, name, ret, *args):
    f=getattr(lib,name)
    f.argtypes=args
    f.restype=ret
    return f

def xlib():
    lib=C.CDLL('libX11.so.6')
    for name, ret, args in [
        ('OpenDisplay',V,[C.c_char_p]),('DefaultRootWindow',W,[V]),
        ('GetGeometry',I,[V,W,PW,PI,PI,PU,PU,PU,PU]),
        ('GetInputFocus',I,[V,PW,PI]),('QueryPointer',I,[V,W,PW,PW,PI,PI,PI,PI,PU]),
        ('InternAtom',W,[V,C.c_char_p,I]),('GetWindowProperty',I,[V,W,W,L,L,I,W,PW,PI,PW,PW,C.POINTER(V)]),
        ('Free',I,[V]),('QueryExtension',I,[V,C.c_char_p,PI,PI,PI]),
        ('GetEventData',I,[V,C.POINTER(Cookie)]),('FreeEventData',None,[V,C.POINTER(Cookie)]),
        ('Pending',I,[V]),('NextEvent',I,[V,C.POINTER(Event)]),
        ('TranslateCoordinates',I,[V,W,W,I,I,PI,PI,PW]),('SendEvent',I,[V,W,I,L,C.POINTER(Event)]),
        ('Flush',I,[V]),('CloseDisplay',I,[V]),('Sync',I,[V,I]),('SetErrorHandler',V,[V])]:
        proto(lib,'X'+name,ret,*args)
    return lib

class X11:
    def __init__(self):
        self.x=xlib()
        self.d=self.x.XOpenDisplay(None)
        if not self.d:
            raise RuntimeError('No X11 display. Start VS Code in a graphical desktop session.')
        self.root=self.x.XDefaultRootWindow(self.d)
        self.atom=self.x.XInternAtom(self.d,b'_NET_WM_PID',0)
        self.owner=None
        self.points=[]
        self.listening=False
        self.errors=[]
        self.handler=C.CFUNCTYPE(I,V,V)(lambda d,e: self.errors.append(1) or 0)
        self.previous_handler=self.x.XSetErrorHandler(self.handler)
    def focus(self):
        win=W()
        self.x.XGetInputFocus(self.d,C.byref(win),C.byref(I()))
        return win.value
    def pid(self,w):
        data=V()
        fmt=I()
        n=W()
        status=self.x.XGetWindowProperty(self.d,w,self.atom,0,1,0,6,C.byref(W()),C.byref(fmt),
                                         C.byref(n),C.byref(W()),C.byref(data))
        try:
            if not status and fmt.value==32 and n.value and data:
                return C.cast(data,PW)[0]
            return 0
        finally:
            if data: self.x.XFree(data)
    def pointer(self,w):
        x,y,state=I(),I(),U()
        ok=self.x.XQueryPointer(self.d,w,C.byref(W()),C.byref(W()),C.byref(I()),C.byref(I()),
                                C.byref(x),C.byref(y),C.byref(state))
        if not ok: raise RuntimeError('Move the pointer into the focused VS Code window.')
        return x.value,y.value,state.value
    def inside(self,w,x,y):
        width,height=U(),U()
        ok=self.x.XGetGeometry(self.d,w,C.byref(W()),C.byref(I()),C.byref(I()),C.byref(width),
                               C.byref(height),C.byref(U()),C.byref(U()))
        return bool(ok and 0<=x<width.value and 0<=y<height.value)
    def listen(self):
        try:
            self.xi=C.CDLL('libXi.so.6')
            op=I()
            if not self.x.XQueryExtension(self.d,b'XInputExtension',C.byref(op),C.byref(I()),C.byref(I())):
                return False
            self.op=op.value
            version=proto(self.xi,'XIQueryVersion',I,V,PI,PI)
            if version(self.d,C.byref(I(2)),C.byref(I(0)))!=0: return False
            select=proto(self.xi,'XISelectEvents',I,V,W,C.POINTER(XIEventMask),I)
            mask=(C.c_ubyte*1)(1<<4)  # XI_ButtonPress on master pointers, scoped to owner
            events=XIEventMask(1,1,mask)
            self.errors.clear()
            result=select(self.d,self.owner,C.byref(events),1)
            self.x.XSync(self.d,0)
            return result==0 and not self.errors
        except (OSError,AttributeError):
            return False
    def attach(self,boxes,pid):
        w=self.focus()
        if w<2 or self.pid(w)!=pid or not editor(pid): return False
        self.owner=w
        self.boxes=boxes
        self.points=[(x+width//2,y+height//2) for x,y,width,height in boxes]
        if not all(self.inside(w,*point) for point in self.points): return False
        self.listening=self.listen()
        return self.listening
    def send(self, index, button, stamp=0):
        if self.focus()!=self.owner or not editor(self.pid(self.owner)): return
        x,y=self.points[index]
        if not self.inside(self.owner,x,y): raise RuntimeError('Preview moved outside the window.')
        rx,ry=I(),I()
        if not self.x.XTranslateCoordinates(self.d,self.owner,self.root,x,y,C.byref(rx),C.byref(ry),C.byref(W())):
            raise RuntimeError('The selected window moved off screen.')
        for typ in (4,5):
            e=Event()
            e.button=Button(typ,0,1,self.d,self.owner,self.root,0,stamp,x,y,rx.value,ry.value,
                            0 if typ==4 else 1<<(button+7),button,1)
            if not self.x.XSendEvent(self.d,self.owner,0,0,C.byref(e)):
                raise RuntimeError('X11 refused a wheel event.')
        self.x.XFlush(self.d)
    def drain(self,discard):
        event=Event()
        self.x.XSync(self.d,0)
        for _ in range(min(512,self.x.XPending(self.d))):
            self.x.XNextEvent(self.d,C.byref(event))
            c=event.cookie
            if discard or c.type!=35 or c.extension!=self.op or c.evtype!=4 or c.send_event: continue
            if not self.x.XGetEventData(self.d,C.byref(c)): continue
            try:
                btn=C.cast(c.data,C.POINTER(DeviceButton)).contents
                if btn.detail not in (4,5) or btn.event!=self.owner or btn.send_event: continue
                target=follower(self.boxes,btn.event_x,btn.event_y)
                if target is not None and not (self.pointer(self.owner)[2] & 77):
                    self.send(target,btn.detail,btn.time)
            finally: self.x.XFreeEventData(self.d,C.byref(c))
    def close(self):
        self.x.XCloseDisplay(self.d)
        self.x.XSetErrorHandler(self.previous_handler)

# The stable libatspi ABI is used directly. No pip, PyGObject or .typelib files.
ACTIVE,SHOWING,VERTICAL,VISIBLE=1,25,29,30
DOCUMENTS={28,82,95}  # internal frame, document frame, web document
SCROLLBAR=48

def library():
    lib=C.CDLL('libatspi.so.0')
    for name,ret,args in [
      ('init',I,[]),('exit',I,[]),('get_desktop',V,[I]),
      ('accessible_get_process_id',U,[V,V]),('accessible_get_child_count',I,[V,V]),
      ('accessible_get_child_at_index',V,[V,I,V]),('accessible_get_role',I,[V,V]),
      ('accessible_get_state_set',V,[V]),('state_set_contains',I,[V,I]),
      ('accessible_get_component_iface',V,[V]),('component_get_extents',PI,[V,I,V]),
      ('accessible_get_value_iface',V,[V]),('value_set_current_value',I,[V,C.c_double,V]),
      *[('value_get_'+key+'_value',C.c_double,[V,V]) for key in ('current','minimum','maximum')]]:
        setattr(lib,name,proto(lib,'atspi_'+name,ret,*args))
    proto(lib,'g_object_unref',None,V)
    proto(lib,'g_free',None,V)
    proto(lib,'g_main_context_iteration',I,V,I)
    return lib

class Node:
    def __init__(self,lib,ptr):
        self.lib,self.ptr=lib,ptr
    def __del__(self):
        if self.ptr: self.lib.g_object_unref(self.ptr)
    def children(self):
        for i in range(min(300,self.lib.accessible_get_child_count(self.ptr,None))):
            ptr=self.lib.accessible_get_child_at_index(self.ptr,i,None)
            if ptr: yield Node(self.lib,ptr)
    def states(self,*states):
        s=self.lib.accessible_get_state_set(self.ptr)
        if not s: return False
        try: return all(self.lib.state_set_contains(s,i) for i in states)
        finally: self.lib.g_object_unref(s)
    def rect(self,coord=1):
        obj=self.lib.accessible_get_component_iface(self.ptr)
        if not obj: return
        try:
            r=self.lib.component_get_extents(obj,coord,None) # window-relative by default
            if r:
                try: return tuple(r[:4])
                finally: self.lib.g_free(r)
        finally: self.lib.g_object_unref(obj)
    def role(self): return self.lib.accessible_get_role(self.ptr,None)
    def pid(self): return self.lib.accessible_get_process_id(self.ptr,None)
    def bar(self):
        ptr=self.lib.accessible_get_value_iface(self.ptr)
        if ptr: return Bar(self.lib,ptr)

class Bar(Node):
    def limits(self):
        lo=self.lib.value_get_minimum_value(self.ptr,None)
        hi=self.lib.value_get_maximum_value(self.ptr,None)
        if not hi>lo: raise RuntimeError('No scroll range.')
        return lo,hi
    def read(self):
        lo,hi=self.limits()
        value=100*(self.lib.value_get_current_value(self.ptr,None)-lo)/(hi-lo)
        if not math.isfinite(value): raise RuntimeError('Invalid scroll position.')
        return min(100,max(0,value))
    def write(self,pct):
        lo,hi=self.limits()
        if not 0<=pct<=100 or not self.lib.value_set_current_value(self.ptr,lo+(hi-lo)*pct/100,None):
            raise RuntimeError('The viewer refused the scroll position.')

def discover(window):
    candidates=[]
    bars=[]
    todo=deque([window])
    for _ in range(3500):
        if not todo: break
        el=todo.popleft()
        role=el.role()
        if role in DOCUMENTS and el.states(SHOWING,VISIBLE):
            r=el.rect()
            if r and r[2]>=120 and r[3]>=100: candidates.append((r,el))
        elif role==SCROLLBAR and el.states(SHOWING,VISIBLE,VERTICAL):
            r=el.rect()
            bar=el.bar()
            if r and bar:
                try: bar.limits()
                except RuntimeError: continue
                bars.append((r,bar))
        if role not in (48,60,61,62,63): todo.extend(el.children())
    return candidates,bars

def bar_at(box,bars):
    x,y,w,h=box
    for (bx,by,bw,bh),bar in bars:
        if abs(bx+bw-x-w)<30 and abs(by-y)<40 and 0.7*h<=bh<=1.1*h: return bar

def focused_editor_pid(win):
    # A non-local D-Bus transport may not supply process credentials.
    # Only use a focused X11 editor with exactly matching on-screen bounds.
    if not os.environ.get('DISPLAY'): return None
    try: x=X11()
    except (OSError,RuntimeError): return None
    try:
        w=x.focus()
        if w<2: return None
        pid=x.pid(w)
        if not editor(pid): return None
        width,height,rx,ry=U(),U(),I(),I()
        if not x.x.XGetGeometry(x.d,w,C.byref(W()),C.byref(I()),C.byref(I()),C.byref(width),
                                C.byref(height),C.byref(U()),C.byref(U())): return None
        if not x.x.XTranslateCoordinates(x.d,w,x.root,0,0,C.byref(rx),C.byref(ry),C.byref(W())): return None
        if win.rect(0)==(rx.value,ry.value,width.value,height.value) and x.focus()==w: return pid
    finally: x.close()

class Access:
    def __init__(self):
        self.lib=library()
        if self.lib.init()!=0: raise RuntimeError('Desktop accessibility is unavailable.')
        ptr=self.lib.get_desktop(0)
        if not ptr: raise RuntimeError('No AT-SPI desktop is available.')
        self.root=Node(self.lib,ptr)
        self.window=self.x=None
        self.bars=[]
    def detect(self):
        self.window=None
        for app in self.root.children():
            pid=app.pid()
            unknown=pid in (0,0xffffffff)
            if not unknown and not editor(pid): continue
            for win in app.children():
                if win.states(ACTIVE):
                    owner=focused_editor_pid(win) if unknown else pid
                    if not owner: continue
                    self.window,self.pid=win,owner
                    self.docs,self.available=discover(win)
                    # Chromium exposes both the viewport and a full-height document.
                    bounds=win.rect()
                    if bounds:
                        self.docs=[(r,d) for r,d in self.docs if r[0]>=-2 and r[1]>=-2
                                   and r[0]+r[2]<=bounds[2]+2 and r[1]+r[3]<=bounds[3]+2]
                    return 'boxes '+json.dumps([r for r,_ in self.docs])
        return 'inactive'
    def geometry(self):
        return all(doc.states(SHOWING,VISIBLE) and doc.rect()==box for box,doc in self.pair)
    def attach(self,indices,tracking="auto"):
        self.pair=[self.docs[int(i)] for i in indices]
        if not self.geometry(): return 'changed'
        boxes=[r for r,_ in self.pair]
        self.bars=[bar_at(r,self.available) for r in boxes]
        if tracking!='wheel' and all(self.bars) and self.bars[0].ptr!=self.bars[1].ptr:
            return self.read()
        if tracking=='percentage': return 'waiting'
        if os.environ.get('DISPLAY'):
            try:
                self.x=X11()
                if self.x.attach(boxes,self.pid):
                    self.next_check=0
                    return 'wheel'
            except (OSError,RuntimeError): pass
            if self.x: self.x.close()
            self.x=None
        if tracking=='wheel':
            raise RuntimeError('Wheel tracking needs an X11 or XWayland window with XInput 2. Choose Automatic for Wayland.')
        return 'waiting'
    def read(self):
        return 'read %.8f %.8f -1' % (self.bars[0].read(),self.bars[1].read())
    def command(self,line):
        for _ in range(32):
            if not self.lib.g_main_context_iteration(None,False): break
        if line=='detect': return self.detect()
        if not self.window or not self.window.states(ACTIVE): return 'inactive'
        if line.startswith('pair '):
            parts=line.split()
            tracking=parts[3] if len(parts)==4 else 'auto'
            if len(parts) not in (3,4) or tracking not in ('auto','percentage','wheel'):
                raise RuntimeError('Unknown tracking request.')
            return self.attach(parts[1:3],tracking)
        if line=='poll':
            if self.x.focus()!=self.x.owner: return 'inactive'
            if time.monotonic()>=self.next_check or self.x.x.XPending(self.x.d):
                if not self.geometry(): return 'changed'
                self.next_check=time.monotonic()+0.5
            self.x.drain(False)
            return 'ok'
        if not self.geometry(): return 'changed'
        if line=='read': return self.read()
        if line.startswith('set '):
            _,idx,value=line.split()
            self.bars[int(idx)].write(float(value))
            return 'ok'
        raise RuntimeError('Unexpected command.')
    def close(self):
        if self.x: self.x.close()
        lib=self.lib
        self.__dict__.clear()
        lib.exit()

def main():
    helper=None
    for line in sys.stdin:
        try:
            if helper is None:
                if not (os.getenv('DISPLAY') or os.getenv('WAYLAND_DISPLAY')):
                    raise RuntimeError('No graphical desktop session.')
                helper=Access()
            print(helper.command(line.strip()),flush=True)
        except Exception as exc:
            print('error '+' '.join(str(exc).splitlines()),flush=True)
            break
    if helper: helper.close()

if __name__=='__main__': main()
