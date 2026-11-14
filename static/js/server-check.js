/* Live Server only serves files. Authentication and checkout require Flask. */
(() => {
  const localHost = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
  const liveServer = localHost && ['5500', '5501'].includes(window.location.port);
  if (liveServer || window.location.protocol === 'file:') {
    const destination = new URL('http://127.0.0.1:5050/');
    destination.hash = window.location.hash;
    window.location.replace(destination.href);
  }
})();
