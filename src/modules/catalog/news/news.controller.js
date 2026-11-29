const createError = require('http-errors');
const News = require('./news.model');
const { parsePageParams } = require('../../../utils/paginate');
const { ok } = require('../../../utils/apiResponse');

/**
 * Chuyển đổi tiêu đề tiếng Việt có dấu thành slug không dấu
 */
function slugify(text) {
  return text
    .toString()
    .toLowerCase()
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9 -]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

module.exports = {
  /**
   * Danh sách bài viết trong quản trị
   */
  async adminList(req, res) {
    const { page, perPage } = parsePageParams(req.query);
    const q = req.query.q || '';
    const category = req.query.category || '';
    const status = req.query.status || '';

    const { data: newsList, pagination } = await News.list({ page, perPage, q, category, status });

    res.render('catalog/news/list', {
      layout: 'admin',
      title: 'Quản lý Tin tức & Khuyến mãi',
      newsList,
      pagination,
      q,
      selectedCategory: category,
      selectedStatus: status,
    });
  },

  /**
   * Form tạo bài viết mới
   */
  showCreate(_req, res) {
    res.render('catalog/news/form', {
      layout: 'admin',
      title: 'Soạn bài viết mới',
      isEdit: false,
      newsItem: {
        category: 'news',
        status: 'published',
      },
    });
  },

  /**
   * Xử lý tạo bài viết mới
   */
  async create(req, res) {
    const { title, slug, summary, content, thumbnail, category, status } = req.body;

    if (!title || !content) {
      req.flash('danger', 'Vui lòng nhập tiêu đề và nội dung bài viết.');
      return res.render('catalog/news/form', {
        layout: 'admin',
        title: 'Soạn bài viết mới',
        isEdit: false,
        newsItem: req.body,
      });
    }

    const finalSlug = slug && slug.trim() ? slugify(slug) : slugify(title);

    // Kiểm tra trùng slug
    const existing = await News.findBySlug(finalSlug);
    if (existing) {
      req.flash('danger', 'Đường dẫn bài viết (slug) đã tồn tại. Vui lòng chỉnh sửa lại slug.');
      return res.render('catalog/news/form', {
        layout: 'admin',
        title: 'Soạn bài viết mới',
        isEdit: false,
        newsItem: req.body,
      });
    }

    await News.create({
      title,
      slug: finalSlug,
      summary,
      content,
      thumbnail: thumbnail || '/images/news-placeholder.jpg',
      category,
      status,
    });

    req.flash('success', 'Đã đăng bài viết thành công!');
    res.redirect('/admin/news');
  },

  /**
   * Form chỉnh sửa bài viết
   */
  async showEdit(req, res) {
    const id = Number(req.params.id);
    const newsItem = await News.findById(id);

    if (!newsItem) {
      throw createError(404, 'Không tìm thấy bài viết.');
    }

    res.render('catalog/news/form', {
      layout: 'admin',
      title: `Chỉnh sửa: ${newsItem.title}`,
      isEdit: true,
      newsItem,
    });
  },

  /**
   * Xử lý cập nhật bài viết
   */
  async update(req, res) {
    const id = Number(req.params.id);
    const newsItem = await News.findById(id);

    if (!newsItem) {
      throw createError(404, 'Không tìm thấy bài viết.');
    }

    const { title, slug, summary, content, thumbnail, category, status } = req.body;

    if (!title || !content) {
      req.flash('danger', 'Vui lòng nhập tiêu đề và nội dung bài viết.');
      return res.render('catalog/news/form', {
        layout: 'admin',
        title: `Chỉnh sửa: ${title}`,
        isEdit: true,
        newsItem: { ...req.body, id },
      });
    }

    const finalSlug = slug && slug.trim() ? slugify(slug) : slugify(title);

    if (finalSlug !== newsItem.slug) {
      const existing = await News.findBySlug(finalSlug);
      if (existing) {
        req.flash('danger', 'Đường dẫn bài viết (slug) đã tồn tại.');
        return res.render('catalog/news/form', {
          layout: 'admin',
          title: `Chỉnh sửa: ${title}`,
          isEdit: true,
          newsItem: { ...req.body, id },
        });
      }
    }

    await News.update(id, {
      title,
      slug: finalSlug,
      summary,
      content,
      thumbnail: thumbnail || newsItem.thumbnail,
      category,
      status,
    });

    req.flash('success', 'Đã cập nhật bài viết thành công!');
    res.redirect('/admin/news');
  },

  /**
   * Xóa bài viết
   */
  async delete(req, res) {
    const id = Number(req.params.id);
    const newsItem = await News.findById(id);

    if (!newsItem) {
      throw createError(404, 'Không tìm thấy bài viết.');
    }

    await News.delete(id);
    req.flash('success', `Đã xóa bài viết "${newsItem.title}" thành công!`);
    res.redirect('/admin/news');
  },

  /**
   * Trang danh sách tin tức phía khách hàng (/news)
   */
  async publicList(req, res) {
    const { page, perPage } = parsePageParams(req.query, 6);
    const category = req.query.category || '';

    const { data: articles, pagination } = await News.getPublished({ page, perPage, category });

    res.render('catalog/news/public-list', {
      title: 'Tin tức & Khuyến mãi',
      articles,
      pagination,
      selectedCategory: category,
    });
  },

  /**
   * Trang chi tiết bài viết phía khách hàng (/news/:slug)
   */
  async publicDetail(req, res) {
    const { slug } = req.params;
    const article = await News.findBySlug(slug);

    if (!article || article.status !== 'published') {
      throw createError(404, 'Bài viết không tồn tại hoặc đã bị gỡ bỏ.');
    }

    const recentNews = await News.getLatest(4);

    res.render('catalog/news/public-detail', {
      title: article.title,
      article,
      recentNews: recentNews.filter((n) => n.id !== article.id),
    });
  },

  /**
   * API JSON lấy tin tức mới nhất (cho chatbot của TV5)
   */
  async apiLatest(req, res) {
    const limit = Number(req.query.limit) || 5;
    const newsList = await News.getLatest(limit);
    return ok(res, newsList);
  },
};
