const api = require('../../utils/api');

Page({
  data: {
    course: null,
    loadError: '',
    activeTab: 'reviews',
    draft: '',
    ratingOptions: ['1 分', '2 分', '3 分', '4 分', '5 分'],
    ratingFields: [
      { field: 'overallRating', label: '总体评价' },
      { field: 'teachingRating', label: '教学质量' },
      { field: 'valueRating', label: '课程收获' },
      { field: 'recommendation', label: '推荐意愿' }
    ],
    ratings: { overallRating: 4, teachingRating: 4, valueRating: 4, recommendation: 4 },
    submitting: false,
    answerDrafts: {},
    answeringQid: '',
    toast: ''
  },

  onLoad(options) {
    this.courseId = options.id;
    this.loadCourse();
  },

  loadCourse() {
    // 优先使用目录页已加载的数据，避免整库重复拉取
    const cached = getApp().globalData.courses.find(course => course.id === this.courseId);
    if (cached) {
      this.setCourse(cached);
      return;
    }
    wx.request({
      url: `${api.BASE_URL}/courses`,
      success: res => {
        const found = (res.data.courses || []).find(course => course.id === this.courseId);
        if (found) this.setCourse(api.decorateCourse(found));
        else this.setData({ loadError: '课程不存在或暂不可见' });
      },
      fail: () => this.setData({ loadError: '网络请求失败，请稍后重试' })
    });
  },

  setCourse(course) {
    // 评价与问答补充格式化后的日期
    const view = Object.assign({}, course, {
      reviews: (course.reviews || []).map(review => Object.assign({}, review, { dateText: api.formatDate(review.createdAt) })),
      questions: (course.questions || []).map(question => Object.assign({}, question, {
        answers: (question.answers || []).map(answer => Object.assign({}, answer, { dateText: api.formatDate(answer.createdAt) }))
      }))
    });
    wx.setNavigationBarTitle({ title: view.name });
    this.setData({ course: view });
    this.syncToGlobal(view);
  },

  syncToGlobal(view) {
    const app = getApp();
    const index = app.globalData.courses.findIndex(course => course.id === view.id);
    if (index >= 0) app.globalData.courses[index] = view;
  },

  onSwitchTab(event) {
    this.setData({ activeTab: event.currentTarget.dataset.tab, draft: '' });
  },

  onDraftInput(event) {
    this.setData({ draft: event.detail.value });
  },

  onRatingChange(event) {
    this.setData({ [`ratings.${event.currentTarget.dataset.field}`]: Number(event.detail.value) });
  },

  onAnswerInput(event) {
    const qid = event.currentTarget.dataset.qid;
    this.setData({ [`answerDrafts.${qid}`]: event.detail.value });
  },

  async postContribution() {
    const content = this.data.draft.trim();
    if (!content) {
      this.showToast(this.data.activeTab === 'reviews' ? '请写下评价内容' : '请写下问题');
      return;
    }
    this.setData({ submitting: true });
    try {
      if (this.data.activeTab === 'reviews') {
        const scores = this.data.ratings;
        const review = await api.request(`courses/${this.courseId}/reviews`, { method: 'POST', data: { content, overallRating: scores.overallRating + 1, teachingRating: scores.teachingRating + 1, valueRating: scores.valueRating + 1, recommendation: scores.recommendation + 1 } });
        if (review.status === 'approved') {
          const course = this.data.course;
          course.reviews.unshift(Object.assign({}, review, { dateText: api.formatDate(review.createdAt) }));
          course.reviewCount = course.reviews.length;
          this.setData({ course, draft: '' });
          this.syncToGlobal(course);
          getApp().globalData.coursesLoaded = false;
          this.showToast('评价已发布，感谢分享！');
        } else {
          this.setData({ draft: '' });
          this.showToast('评价已提交，审核通过后将公开显示。');
        }
      } else {
        const question = await api.request(`courses/${this.courseId}/questions`, { method: 'POST', data: { content } });
        const course = this.data.course;
        course.questions.unshift(Object.assign({ answers: [] }, question));
        course.questionCount = course.questions.length;
        this.setData({ course, draft: '' });
        this.syncToGlobal(course);
        this.showToast('问题已发布。');
      }
    } catch (error) {
      this.showToast(error.message);
    } finally {
      this.setData({ submitting: false });
    }
  },

  async postAnswer(event) {
    const qid = event.currentTarget.dataset.qid;
    const content = (this.data.answerDrafts[qid] || '').trim();
    if (!content) {
      this.showToast('请写下回答');
      return;
    }
    this.setData({ answeringQid: qid });
    try {
      const answer = await api.request(`courses/${this.courseId}/questions/${qid}/answers`, { method: 'POST', data: { content } });
      const course = this.data.course;
      const question = course.questions.find(item => item.id === qid);
      question.answers.unshift(Object.assign({}, answer));
      this.setData({ course, [`answerDrafts.${qid}`]: '' });
      this.syncToGlobal(course);
      this.showToast('回答已发布。');
    } catch (error) {
      this.showToast(error.message);
    } finally {
      this.setData({ answeringQid: '' });
    }
  },

  showToast(message) {
    this.setData({ toast: message });
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => this.setData({ toast: '' }), 2600);
  }
});
