// Not a client module: the root layout (a server component) needs this string as plain text.
export const THEME_KEY = 'wp-theme';

/**
 * Runs in <head> before the first paint, so a returning visitor never sees a flash of the wrong theme.
 * Kept as plain ES5 text; it must behave exactly like parseTheme + resolveTheme + applyTheme.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var p=localStorage.getItem('${THEME_KEY}');if(p!=='light'&&p!=='dark')p='system';var d=p==='system'?window.matchMedia('(prefers-color-scheme: dark)').matches:p==='dark';var r=document.documentElement;r.dataset.theme=d?'dark':'light';r.dataset.themePref=p;r.style.colorScheme=d?'dark':'light'}catch(e){document.documentElement.dataset.theme='dark'}})()`;

