const createError = require('http-errors');
const Faq = require('./faqs.model');
const { parsePageParams } = require('../../../utils/paginate');
const { ok } = require('../../../utils/apiResponse');

const FAQ_CATEGORIES = [
  { key: 'general', label: 'Thông tin chung' },
  { key: 'booking', label: 'Đặt vé & Giữ chỗ' },
  { key: 'cancellation', label: 'Đổi trả & Hủy vé' },
  { key: 'payment', label: 'Thanh toán trực tuyến' },
  { key: 'luggage', label: 'Quy định hành lý' },
];

module.exports = {
  /**
   * Danh sách câu hỏi trong admin
   */
  async adminList(req, res) {
    const { page, perPage } = parsePageParams(req.query);
    const q = req.query.q || '';
    const category = req.query.category || '';

    const { data: faqs, pagination } = await Faq.list({ page, perPage, q, category });

    res.render('catalog/faqs/list', {
      layout: 'admin',
      title: 'Quản lý Hỏi đáp & Chính sách',
      faqs,
      pagination,
      categories: FAQ_CATEGORIES,
      q,
      selectedCategory: category,
    });
  },

  /**
   * Form tạo câu hỏi mới
   */
  showCreate(_req, res) {
    res.render('catalog/faqs/form', {
      layout: 'admin',
      title: 'Thêm câu hỏi FAQ mới',
      isEdit: false,
      categories: FAQ_CATEGORIES,
      faq: {
        category: 'general',
        sort_order: 1,
        is_active: true,
      },
    });
  },

  /**
   * Xử lý thêm câu hỏi mới
   */
  async create(req, res) {
    const { question, answer, category, sort_order, is_active } = req.body;

    if (!question || !answer) {
      req.flash('danger', 'Vui lòng nhập cả câu hỏi và nội dung trả lời.');
      return res.render('catalog/faqs/form', {
        layout: 'admin',
        title: 'Thêm câu hỏi FAQ mới',
        isEdit: false,
        categories: FAQ_CATEGORIES,
        faq: req.body,
      });
    }

    await Faq.create({ question, answer, category, sort_order, is_active });
    req.flash('success', 'Đã thêm câu hỏi FAQ thành công!');
    res.redirect('/admin/faqs');
  },

  /**
   * Form chỉnh sửa câu hỏi
   */
  async showEdit(req, res) {
    const id = Number(req.params.id);
    const faq = await Faq.findById(id);

    if (!faq) {
      throw createError(404, 'Không tìm thấy câu hỏi.');
    }

    res.render('catalog/faqs/form', {
      layout: 'admin',
      title: 'Chỉnh sửa câu hỏi FAQ',
      isEdit: true,
      categories: FAQ_CATEGORIES,
      faq,
    });
  },

  /**
   * Xử lý cập nhật câu hỏi
   */
  async update(req, res) {
    const id = Number(req.params.id);
    const faq = await Faq.findById(id);

    if (!faq) {
      throw createError(404, 'Không tìm thấy câu hỏi.');
    }

    const { question, answer, category, sort_order, is_active } = req.body;

    if (!question || !answer) {
      req.flash('danger', 'Vui lòng nhập cả câu hỏi và nội dung trả lời.');
      return res.render('catalog/faqs/form', {
        layout: 'admin',
        title: 'Chỉnh sửa câu hỏi FAQ',
        isEdit: true,
        categories: FAQ_CATEGORIES,
        faq: { ...req.body, id },
      });
    }

    await Faq.update(id, { question, answer, category, sort_order, is_active });
    req.flash('success', 'Đã cập nhật câu hỏi FAQ thành công!');
    res.redirect('/admin/faqs');
  },

  /**
   * Xóa câu hỏi
   */
  async delete(req, res) {
    const id = Number(req.params.id);
    const faq = await Faq.findById(id);

    if (!faq) {
      throw createError(404, 'Không tìm thấy câu hỏi.');
    }

    await Faq.delete(id);
    req.flash('success', 'Đã xóa câu hỏi FAQ thành công!');
    res.redirect('/admin/faqs');
  },

  /**
   * Trang hiển thị hỏi đáp cho khách hàng (/pages/faq)
   */
  async publicFaq(_req, res) {
    const rawFaqs = await Faq.getActiveFaqs();

    // Nhóm FAQ theo từng chuyên mục
    const groupedFaqs = FAQ_CATEGORIES.map((cat) => ({
      categoryKey: cat.key,
      categoryLabel: cat.label,
      items: rawFaqs.filter((f) => f.category === cat.key),
    })).filter((cat) => cat.items.length > 0);

    res.render('catalog/faqs/public-faq', {
      title: 'Câu hỏi thường gặp & Chính sách',
      groupedFaqs,
    });
  },

  /**
   * API JSON lấy toàn bộ câu hỏi (dành cho trợ lý ảo Chatbot TV5)
   */
  async apiList(_req, res) {
    const faqs = await Faq.getActiveFaqs();
    return ok(res, faqs);
  },
};
