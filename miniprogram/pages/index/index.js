const api = require('../../utils/api');

Page({
  data: {
    loading: true,
    heroTitleLine1: '把选课，',
    keyword: '',
    sortOptions: ['推荐评分', '评价最多', '课程名称', '最近收录'],
    sortIndex: 0,
    categories: [],
    activeCategory: 'all',
    guide: null,
    filteredCourses: [],
    page: 1,
    totalPages: 1,
    resultCount: 0,
    courseCount: 0,
    reviewCount: 0,
    categoryOptions: api.CATEGORIES,
    newCategoryIndex: 0,
    showNewCourse: false,
    newName: '',
    newTeacher: '',
    submittingCourse: false,
    toast: ''
  },

  onLoad() {
    this.courses = [];
    this.requestId = 0;
    this.loadCourses();
  },

  onPullDownRefresh() {
    this.loadCourses().finally(() => wx.stopPullDownRefresh());
  },

  onUnload() {
    clearTimeout(this.searchTimer);
    clearTimeout(this._toastTimer);
  },

  onShow() {
    // 从详情页/管理后台返回时同步最新数据；管理端改动会使缓存失效，这里重新拉取
    const app = getApp();
    if (app.globalData.coursesLoaded) {
      this.courses = app.globalData.courses;
      if (app.globalData.catalogMeta) this.applyCatalogMeta(app.globalData.catalogMeta);
    } else if (this.requestId && !this.data.loading) {
      this.loadCourses();
    }
  },

  async loadCourses() {
    const requestId = ++this.requestId;
    this.setData({ loading: true });
    try {
      const sorts = ['rating', 'reviews', 'name', 'new'];
      const params = [`page=${this.data.page}`, 'pageSize=12', `sort=${sorts[this.data.sortIndex]}`];
      if (this.data.activeCategory !== 'all') params.push(`category=${encodeURIComponent(this.data.activeCategory)}`);
      if (this.data.keyword.trim()) params.push(`search=${encodeURIComponent(this.data.keyword.trim())}`);
      const data = await api.request(`courses?${params.join('&')}`);
      if (requestId !== this.requestId) return;
      const app = getApp();
      app.globalData.courses = (data.courses || []).map(api.decorateCourse);
      app.globalData.coursesLoaded = true;
      app.globalData.catalogMeta = { stats: data.stats, pagination: data.pagination };
      this.courses = app.globalData.courses;
      this.applyCatalogMeta(app.globalData.catalogMeta);
    } catch (error) {
      if (requestId === this.requestId) this.showToast(error.message);
    } finally {
      if (requestId === this.requestId) this.setData({ loading: false });
    }
  },

  applyCatalogMeta(meta) {
    const { stats, pagination } = meta;
    this.setData({
      filteredCourses: this.courses,
      courseCount: stats.totalCourses,
      reviewCount: stats.totalReviews,
      categories: api.CATEGORIES.map(key => ({ key, count: stats.categoryCounts[key] || 0 })),
      page: pagination.page,
      totalPages: pagination.totalPages,
      resultCount: pagination.total,
      guide: this.data.activeCategory === 'all' ? null : api.CATEGORY_GUIDES[this.data.activeCategory]
    });
  },

  onSearchInput(event) {
    this.setData({ keyword: event.detail.value, page: 1 });
    clearTimeout(this.searchTimer);
    ++this.requestId;
    this.searchTimer = setTimeout(() => this.loadCourses(), 220);
  },

  onSortChange(event) {
    this.setData({ sortIndex: Number(event.detail.value), page: 1 });
    this.loadCourses();
  },

  onSelectCategory(event) {
    this.setData({ activeCategory: event.currentTarget.dataset.category, page: 1 });
    this.loadCourses();
  },

  changePage(event) {
    const page = this.data.page + Number(event.currentTarget.dataset.step);
    if (this.data.loading || page < 1 || page > this.data.totalPages) return;
    this.setData({ page });
    this.loadCourses();
    wx.pageScrollTo({ scrollTop: 0, duration: 200 });
  },

  onOpenDetail(event) {
    const id = event.currentTarget.dataset.id;
    wx.navigateTo({ url: `/pages/detail/detail?id=${id}` });
  },

  goAdmin() {
    wx.navigateTo({ url: '/pages/admin/admin' });
  },

  openNewCourse() {
    this.setData({ showNewCourse: true });
  },

  closeNewCourse() {
    this.setData({ showNewCourse: false });
  },

  noop() {},

  onNewNameInput(event) { this.setData({ newName: event.detail.value }); },
  onNewTeacherInput(event) { this.setData({ newTeacher: event.detail.value }); },
  onNewCategoryChange(event) { this.setData({ newCategoryIndex: Number(event.detail.value) }); },

  async submitNewCourse() {
    const name = this.data.newName.trim();
    if (!name) {
      this.showToast('请填写课程名称');
      return;
    }
    this.setData({ submittingCourse: true });
    try {
      const course = await api.request('courses', {
        method: 'POST',
        data: { name, teacher: this.data.newTeacher.trim(), category: api.CATEGORIES[this.data.newCategoryIndex] }
      });
      if (course.status === 'approved') {
        this.setData({ page: 1 });
        await this.loadCourses();
      }
      this.setData({ showNewCourse: false, newName: '', newTeacher: '', newCategoryIndex: 0 });
      this.showToast(course.status === 'approved' ? '课程已发布，欢迎补充课程评价！' : '课程已提交，审核通过后将公开。');
    } catch (error) {
      this.showToast(error.message);
    } finally {
      this.setData({ submittingCourse: false });
    }
  },

  showToast(message) {
    this.setData({ toast: message });
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => this.setData({ toast: '' }), 2600);
  }
});
