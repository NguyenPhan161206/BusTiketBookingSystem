const db = require('../../../db/knex');
const { paginate } = require('../../../utils/paginate');

const TABLE = 'news';

module.exports = {
  /**
   * Lấy danh sách tin tức trong trang quản trị
   */
  async list({ page = 1, perPage = 10, q = '', category = '', status = '' } = {}) {
    let query = db(TABLE).orderBy('created_at', 'desc');

    if (q && q.trim()) {
      const keyword = `%${q.trim().toLowerCase()}%`;
      query = query.where((builder) => {
        builder
          .whereRaw('LOWER(title) LIKE ?', [keyword])
          .orWhereRaw('LOWER(summary) LIKE ?', [keyword]);
      });
    }

    if (category) {
      query = query.where({ category });
    }

    if (status) {
      query = query.where({ status });
    }

    return paginate(query, { page, perPage });
  },

  /**
   * Lấy chi tiết bài viết theo ID
   */
  findById(id) {
    return db(TABLE).where({ id }).first();
  },

  /**
   * Lấy chi tiết bài viết theo Slug
   */
  findBySlug(slug) {
    return db(TABLE).where({ slug }).first();
  },

  /**
   * Thêm bài viết mới
   */
  async create(data) {
    const [news] = await db(TABLE)
      .insert({
        title: data.title.trim(),
        slug: data.slug.trim(),
        summary: data.summary ? data.summary.trim() : null,
        content: data.content,
        thumbnail: data.thumbnail || null,
        category: data.category || 'news',
        status: data.status || 'published',
        published_at: data.published_at || new Date(),
        created_at: new Date(),
        updated_at: new Date(),
      })
      .returning('*');
    return news;
  },

  /**
   * Cập nhật bài viết
   */
  async update(id, data) {
    const [updated] = await db(TABLE)
      .where({ id })
      .update({
        title: data.title.trim(),
        slug: data.slug.trim(),
        summary: data.summary ? data.summary.trim() : null,
        content: data.content,
        thumbnail: data.thumbnail || null,
        category: data.category || 'news',
        status: data.status || 'published',
        updated_at: new Date(),
      })
      .returning('*');
    return updated;
  },

  /**
   * Xóa bài viết
   */
  delete(id) {
    return db(TABLE).where({ id }).del();
  },

  /**
   * Lấy danh sách tin tức đã xuất bản cho khách hàng xem
   */
  getPublished({ page = 1, perPage = 9, category = '' } = {}) {
    let query = db(TABLE).where({ status: 'published' }).orderBy('published_at', 'desc');

    if (category) {
      query = query.where({ category });
    }

    return paginate(query, { page, perPage });
  },

  /**
   * Lấy tin mới nhất cho chatbot và widget
   */
  getLatest(limit = 5) {
    return db(TABLE).where({ status: 'published' }).orderBy('published_at', 'desc').limit(limit);
  },
};
