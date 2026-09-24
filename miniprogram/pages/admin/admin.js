const api = require('../../utils/api');

Page({
  data: {
    token: '',
    account: 'admin',
    password: '',
    loggingIn: false,
    dashboard: null,
    visibleCourses: [],
    courseTotal: 0,
    page: 1,
    totalPages: 1,
    modeUpdating: false,
    acting: false,
    pendingDelete: null,
    deleting: false,
    toast: ''
  },

  onLoad() {
    const token = wx.getStorageSync('adminToken');
    if (token) {
      this.setData({ token });
      this.loadDashboard();
    }
  },

  goBack() {
    wx.navigateBack({
      fail: () => wx.reLaunch({ url: '/pages/index/index' })
    });
  },

  onAccountInput(event) { this.setData({ account: event.detail.value }); },
  onPasswordInput(event) { this.setData({ password: event.detail.value }); },

  async login() {
    this.setData({ loggingIn: true });
    try {
      const data = await api.request('admin/login', {
        method: 'POST',
        data: { account: this.data.account, password: this.data.password }
      });
      wx.setStorageSync('adminToken', data.token);
      this.setData({ token: data.token, password: '' });
      this.loadDashboard();
    } catch (error) {
      this.showToast(error.message);
    } finally {
      this.setData({ loggingIn: false });
    }
  },

  async logout() {
    try {
      await api.request('admin/logout', { method: 'POST', header: api.authHeader() });
    } catch (error) { /* 本地退出不依赖远端成功 */ }
    wx.removeStorageSync('adminToken');
    this.setData({ token: '', dashboard: null, visibleCourses: [] });
    this.showToast('已退出管理员登录。');
  },

  async loadDashboard() {
    try {
      const dashboard = await api.request('admin/dashboard', { header: api.authHeader() });
      this.allCourses = dashboard.courses;
      dashboard.courses.forEach(course => {
        course.statusClass = api.courseStatus(course);
        course.statusText = api.statusText(course.status);
        course.reviews.forEach(review => {
          review.statusClass = api.courseStatus(review);
          review.statusText = api.statusText(review.status);
          review.dateText = api.formatDate(review.createdAt);
          review.ratingText = review.overallRating ? `总体 ${review.overallRating}/5 · 教学 ${review.teachingRating}/5 · 收获 ${review.valueRating}/5 · 推荐 ${review.recommendation}/5` : '历史文字评价 · 不计入评分';
        });
      });
      this.allCourses.sort((a, b) => Number(b.statusClass === 'pending' || b.reviews.some(r => r.statusClass === 'pending')) - Number(a.statusClass === 'pending' || a.reviews.some(r => r.statusClass === 'pending')));
      this.setData({ dashboard: { settings: dashboard.settings, summary: dashboard.summary }, courseTotal: dashboard.courses.length });
      this.renderPage();
    } catch (error) {
      // 网络故障不应清除仍有效的会话，方便管理员直接重试。
      if (error.statusCode === 401) {
        wx.removeStorageSync('adminToken');
        this.setData({ token: '', dashboard: null, visibleCourses: [] });
      }
      this.showToast(error.message);
    }
  },

  invalidateCoursesCache() {
    // 管理端改动数据后使首页的课程缓存失效，返回首页时重新拉取
    const app = getApp();
    app.globalData.courses = [];
    app.globalData.coursesLoaded = false;
    app.globalData.catalogMeta = null;
  },

  renderPage() {
    const courses = this.allCourses || [];
    const totalPages = Math.max(1, Math.ceil(courses.length / 8));
    const page = Math.min(this.data.page, totalPages);
    this.setData({ page, totalPages, visibleCourses: courses.slice((page - 1) * 8, page * 8) });
  },

  changePage(event) {
    const page = this.data.page + Number(event.currentTarget.dataset.step);
    if (page < 1 || page > this.data.totalPages) return;
    this.setData({ page });
    this.renderPage();
    wx.pageScrollTo({ scrollTop: 0, duration: 200 });
  },

  async setReviewMode(event) {
    // data-required="{{true}}" 传入的是布尔值，需同时兼容布尔与字符串
    const raw = event.currentTarget.dataset.required;
    const required = raw === true || raw === 'true';
    if (!this.data.dashboard || this.data.modeUpdating || required === this.data.dashboard.settings.reviewRequired) return;
    this.setData({ modeUpdating: true });
    try {
      // wx.request 不支持 PATCH，管理端更新统一使用 PUT
      const settings = await api.request('admin/settings', {
        method: 'PUT',
        header: api.authHeader(),
        data: { reviewRequired: required }
      });
      this.setData({ 'dashboard.settings': settings });
      this.showToast(required ? '已开启审核：新内容将等待审核。' : '已关闭审核：新内容将自动公开。');
    } catch (error) {
      this.showToast(error.message);
    } finally {
      this.setData({ modeUpdating: false });
    }
  },

  async moderate(event) {
    const { kind, course, review, status } = event.currentTarget.dataset;
    if (this.data.acting) return;
    const path = kind === 'review' ? `admin/courses/${course}/reviews/${review}` : `admin/courses/${course}`;
    this.setData({ acting: true });
    try {
      await api.request(path, { method: 'PUT', header: api.authHeader(), data: { status } });
      this.invalidateCoursesCache();
      await this.loadDashboard();
      this.showToast('管理操作已完成。');
    } catch (error) {
      this.showToast(error.message);
    } finally {
      this.setData({ acting: false });
    }
  },

  askDelete(event) {
    const { kind, course, review } = event.currentTarget.dataset;
    const isReview = kind === 'review';
    this.setData({
      pendingDelete: {
        kind, course, review,
        title: isReview ? '确认删除这条评价？' : '确认删除这门课程？',
        text: isReview
          ? '删除后，该评价将从系统中永久移除，且无法恢复。'
          : '删除后，该课程及其全部评价、问答将永久移除，且无法恢复。'
      }
    });
  },

  cancelDelete() {
    this.setData({ pendingDelete: null });
  },

  noop() {},

  async executeDelete() {
    const target = this.data.pendingDelete;
    if (!target || this.data.deleting) return;
    this.setData({ deleting: true });
    const path = target.kind === 'review'
      ? `admin/courses/${target.course}/reviews/${target.review}`
      : `admin/courses/${target.course}`;
    try {
      await api.request(path, { method: 'DELETE', header: api.authHeader() });
      this.setData({ pendingDelete: null });
      this.invalidateCoursesCache();
      await this.loadDashboard();
      this.showToast('内容已永久删除。');
    } catch (error) {
      this.showToast(error.message);
    } finally {
      this.setData({ deleting: false });
    }
  },

  showToast(message) {
    this.setData({ toast: message });
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => this.setData({ toast: '' }), 2600);
  }
});
