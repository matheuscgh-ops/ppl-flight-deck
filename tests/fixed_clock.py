"""Import this before opening a browser in a suite whose fixtures have fixed dates (October-November 2026): the pages and
Python's date.today() then live on 2026-11-12, at the real time of day, whatever day the suite runs."""
import datetime
import playwright.sync_api as _S

_real = datetime.date
_off = (_real.today() - _real(2026, 11, 12)).days
_JS = "(()=>{const D=Date,o=%d*864e5;class X extends D{constructor(...a){a.length?super(...a):super(D.now()-o)}static now(){return D.now()-o}}window.Date=X})()" % _off
def _wrap(name):
    make = getattr(_S.Browser, name)
    def f(self, *a, **k):
        x = make(self, *a, **k); x.add_init_script(_JS); return x
    setattr(_S.Browser, name, f)
_wrap('new_context'); _wrap('new_page')
class _Date(_real):
    @classmethod
    def today(cls): return _real.today() - datetime.timedelta(days=_off)
datetime.date = _Date
