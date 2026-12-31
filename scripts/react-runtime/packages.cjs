// Everything a student's React code can import by name. To add a package
// (react-router-dom, axios, …): install it in this folder's work copy, add a
// line here, run build.mjs, and commit the two files in public/react-runtime.
// The preview, its error messages and the "available packages" list all follow
// from this list.
module.exports = {
  'react': require('react'),
  'react/jsx-runtime': require('react/jsx-runtime'),
  'react/jsx-dev-runtime': require('react/jsx-dev-runtime'),
  'react-dom': require('react-dom'),
  'react-dom/client': require('react-dom/client'),
};
