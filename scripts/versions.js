/**
 * Spec versions covered by the validators, discovered from the spec/ directory.
 *
 * A new release is picked up as soon as its spec/<YYYY-MM-DD>/ directory exists.
 * Released versions come first in date order, followed by "unreleased".
 */

const fs = require('fs');
const path = require('path');

const RELEASED = /^\d{4}-\d{2}-\d{2}$/;

const directories = fs
  .readdirSync(path.join(__dirname, '..', 'spec'), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

const VERSIONS = [
  ...directories.filter((name) => RELEASED.test(name)).sort(),
  ...directories.filter((name) => name === 'unreleased')
];

module.exports = { VERSIONS };
