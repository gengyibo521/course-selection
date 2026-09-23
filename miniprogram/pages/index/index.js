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
    this.loadCourses();
  },

  onPullDownRefresh() {
    this.loadCourses().finally(() => wx.stopPullDownRefresh());
  },

  onShow() {
    // 从详情页/管理后台返回时同步最新数据；管理端改动会使缓存失效，这里重新拉取
    const app = getApp();
    if (app.globalData.coursesLoaded && app.globalData.courses.length) {
      this.courses = app.globalData.courses;
      this.render();
    } else if (this.courses.length && !this.data.loading) {
      this.loadCourses();
    }
  },

  async loadCourses() {
    this.setData({ loading: true });
    try {
      const data = await api.request('courses?page=1&pageSize=500&sort=rating');
      const app = getApp();
      app.globalData.courses = (data.courses || []).map(api.decorateCourse);
      app.globalData.coursesLoaded = true;
      this.courses = app.globalData.courses;
      this.render();
    } catch (error) {
      this.showToast(error.message);
    } finally {
      this.setData({ loading: false });
    }
  },

  render() {
    const courses = this.courses;
    const keyword = this.data.keyword.trim().toLowerCase();
    const category = this.data.activeCategory;

    let list = courses.filter(course => {
      const matchCategory = category === 'all' || api.courseCategory(course) === category;
      if (!matchCategory) return false;
      if (!keyword) return true;
      const haystack = `${course.name} ${course.teacher} ${api.courseCategory(course)} ${(course.reviews || []).map(r => r.content).join(' ')}`.toLowerCase();
      return haystack.includes(keyword);
    });

    if (this.data.sortIndex === 0) list = list.slice().sort((a, b) => ((b.rating && b.rating.score) || -1) - ((a.rating && a.rating.score) || -1));
    if (this.data.sortIndex === 1) list = list.slice().sort((a, b) => b.reviewCount - a.reviewCount);
    if (this.data.sortIndex === 2) list = list.slice().sort((a, b) => a.name.localeCompare(b.name, 'zh'));
    if (this.data.sortIndex === 3) list = list.slice().sort((a, b) => b.createdAtTs - a.createdAtTs);

    const counts = { '通识选修课': 0, '体育课': 0, '计算机公共课': 0, '英语公共课': 0 };
    courses.forEach(course => { counts[api.courseCategory(course)] += 1; });

    this.setData({
      filteredCourses: list,
      courseCount: courses.length,
      reviewCount: courses.reduce((sum, course) => sum + course.reviewCount, 0),
      categories: api.CATEGORIES.map(key => ({ key, count: counts[key] })),
      guide: category === 'all' ? null : api.CATEGORY_GUIDES[category]
    });
  },

  onSearchInput(event) {
    this.setData({ keyword: event.detail.value });
    this.render();
  },

  onSortChange(event) {
    this.setData({ sortIndex: Number(event.detail.value) });
    this.render();
  },

  onSelectCategory(event) {
    this.setData({ activeCategory: event.currentTarget.dataset.category });
    this.render();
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
      // 与 Web 版一致：无需审核时直接并入列表，待审核时仅提示
      if (course.status === 'approved') {
        this.courses.unshift(api.decorateCourse(Object.assign({ reviews: [], questions: [] }, course)));
        getApp().globalData.courses = this.courses;
        this.render();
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
