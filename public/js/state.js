export const state = {
  courses: [], activeCourse: null, activeTab: 'reviews', activeCategory: 'all',
  adminToken: sessionStorage.getItem('adminToken') || '', adminData: null, pendingDelete: null,
  reviewModeUpdating: false, catalogPage: 1, catalogRequest: 0,
  catalogStats: { totalCourses: 0, totalReviews: 0, categoryCounts: {} },
  catalogPagination: { page: 1, total: 0, totalPages: 1 },
  searchTimer: null, adminSearchTimer: null, adminPage: 1, adminPageSize: 8
};
