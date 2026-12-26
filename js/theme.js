// Runs in <head> so the saved light/dark theme applies before the page paints.
(function(){var r=document.documentElement;try{var t=localStorage.getItem('library_theme');if(t){r.dataset.theme=t;return}}catch(e){}if(!r.dataset.theme)r.dataset.theme='dark';})();
