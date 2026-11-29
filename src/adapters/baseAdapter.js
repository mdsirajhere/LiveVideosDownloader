/**
 * Shared interface for platform integrations
 */
class BaseAdapter {
  constructor(name) {
    this.name = name;
  }

  /**
   * Determine whether this adapter handles the given URL.
   * @param {string} url
   * @returns {boolean}
   */
  matches(url) {
    throw new Error('matches() must be implemented');
  }

  /**
   * Inspect the URL and return structured metadata.
   * @param {string} url
   * @returns {Promise<Object>}
   */
  async inspect(url) {
    throw new Error('inspect() must be implemented');
  }

  getName() {
    return this.name;
  }
}

module.exports = BaseAdapter;
