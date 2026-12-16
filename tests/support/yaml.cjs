'use strict';

// js-yaml 5 loads with the YAML 1.2 core schema, which drops the `<<` merge key. The compose files share their
// environment through anchors (`<<: *api-env`), so the tests read them with the core schema plus the merge tag:
// the values js-yaml 4's default schema gave.
const yaml = require('js-yaml');

const COMPOSE_SCHEMA = yaml.CORE_SCHEMA.withTags([yaml.mergeTag]);

/** Parses a YAML document the way the tests always read compose files and workflows. */
function load(text) {
  return yaml.load(text, { schema: COMPOSE_SCHEMA });
}

module.exports = { load };
