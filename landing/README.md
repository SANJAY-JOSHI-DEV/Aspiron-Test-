# landing/: the 3D picture on the landing page and behind the sign-in

- `scene.js`: the source (three.js 0.160.0). `scene.min.js`: the built file the site loads (three.js is inside it, MIT licence).
- `img/`: pictures of the real app screens, light and dark, with a sample student. Never use a real student's screen here.
- `app29.js` loads these only for people who are not signed in. There are **no server calls** on the landing page.

After a change in `scene.js`, build it again in a folder outside the repository and raise `LP3V` in `app29.js`
(and the `?v=` of `app29.js` in `index.html`):

```
npm i --ignore-scripts esbuild three@0.160.0
NODE_PATH=$PWD/node_modules npx esbuild <repo>/landing/scene.js --bundle --minify --format=esm --target=es2020 --legal-comments=inline --outfile=<repo>/landing/scene.min.js
```

To look at it: `?lp3=1` always draws the 3D, `?lp3=still` draws it without motion, `?lp3=0` shows the still pictures.
