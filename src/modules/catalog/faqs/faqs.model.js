const db = require('../../../db/knex');
const { paginate } = require('../../../utils/paginate');

const TABLE = 'faqs';

module.exports = {
  /**
   * Lấy danh sách câu hỏi trong admin
   */
  async list({ page = 1, perPage = 10, q = '', category = '' } = {}) {
    let query = db(TABLE).orderBy('sort_order', 'asc').orderBy('id', 'asc');

    if (q && q.trim()) {
      const keyword = `%${q.trim().toLowerCase()}%`;
      query = query.where((builder) => {
        builder
          .whereRaw('LOWER(question) LIKE ?', [keyword])
          .orWhereRaw('LOWER(answer) LIKE ?', [keyword]);
      });
    }

    if (category) {
      query = query.where({ category });
    }

    return paginate(query, { page, perPage });
  },

  /**
   * Lấy chi tiết câu hỏi theo ID
   */
  findById(id) {
    return db(TABLE).where({ id }).first();
  },

  /**
   * Thêm câu hỏi mới
   */
  async create(data) {
    const [faq] = await db(TABLE)
      .insert({
        question: data.question.trim(),
        answer: data.answer.trim(),
        category: data.category || 'general',
        sort_order: Number(data.sort_order) || 0,
        is_active: data.is_active === 'true' || data.is_active === true,
        created_at: new Date(),
        updated_at: new Date(),
      })
      .returning('*');
    return faq;
  },

  /**
   * Cập nhật câu hỏi
   */
  async update(id, data) {
    const [updated] = await db(TABLE)
      .where({ id })
      .update({
        question: data.question.trim(),
        answer: data.answer.trim(),
        category: data.category || 'general',
        sort_order: Number(data.sort_order) || 0,
        is_active: data.is_active === 'true' || data.is_active === true,
        updated_at: new Date(),
      })
      .returning('*');
    return updated;
  },

  /**
   * Xóa câu hỏi
   */
  delete(id) {
    return db(TABLE).where({ id }).del();
  },

  /**
   * Lấy danh sách câu hỏi đang bật cho khách xem và cho Chatbot TV5
   */
  getActiveFaqs() {
    return db(TABLE).where({ is_active: true }).orderBy('sort_order', 'asc').orderBy('id', 'asc');
  },
};
