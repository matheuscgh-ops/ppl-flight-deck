"""Import this in a suite written for the Sporty's track: the app opens on Jeppesen, so every page starts with Sporty's chosen
(as if the switch had been pressed in that visit). The demo has the Sporty's track only and is not affected."""
import playwright.sync_api as _S

_JS = "try{sessionStorage.getItem('ppl-flight-deck-track')||sessionStorage.setItem('ppl-flight-deck-track','sportys')}catch(e){}"
def _wrap(name):
    make = getattr(_S.Browser, name)
    def f(self, *a, **k):
        x = make(self, *a, **k); x.add_init_script(_JS); return x
    setattr(_S.Browser, name, f)
_wrap('new_context'); _wrap('new_page')
