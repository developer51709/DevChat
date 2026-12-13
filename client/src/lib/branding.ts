/**
 * Branding values, read from `config/branding.json`.
 *
 * The JSON file is imported directly, so the build contains the strings and
 * they do not need a network request.
 */
import brandingJson from "../../../config/branding.json";

export const branding = brandingJson;
