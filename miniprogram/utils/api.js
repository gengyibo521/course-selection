// 生产环境 API（Supabase Edge Functions，由原 Vercel Serverless 移植）。小程序正式发布前，需在微信公众平台把该域名加入 request 合法域名。
const BASE_URL = 'https://hfimjntwnfvlhrvxctmd.supabase.co/functions/v1/api';

function request(path, options = {}) {
  return new Promise((resolve, reject) => {
    wx.request({
      url: `${BASE_URL}/${path}`,
      method: options.method || 'GET',
      data: options.data,
      header: Object.assign({ 'Content-Type': 'application/json' }, options.header || {}),
      success(res) {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(res.data);
        } else {
          const message = (res.data && res.data.error) || '操作未成功';
          const error = new Error(message);
          error.statusCode = res.statusCode;
          reject(error);
        }
      },
      fail(err) {
        console.error(`[api] ${options.method || 'GET'} ${path} 失败:`, err && err.errMsg);
        reject(new Error(`网络请求失败（${(err && err.errMsg) || '未知原因'}），请检查网络后重试`));
      }
    });
  });
}

const authHeader = () => ({ Authorization: `Bearer ${wx.getStorageSync('adminToken') || ''}` });

// 与 Web 版保持一致的四类课程及选课提示
const CATEGORIES = ['通识选修课', '体育课', '计算机公共课', '英语公共课'];

const CATEGORY_GUIDES = {
  '通识选修课': {
    rule: '本科公共选修课修满 6 学分；每门课程 2 学分，不可重复选择课程，选满共计 3 学期即可。',
    note: '在这里查看和补充课程体验：先搜索课程；已有课程可直接阅读评价，或补充本学期评价。新建课程时，如提示已存在同名课程，建议先返回查看。自由提问区可留下问题，欢迎同学回答。'
  },
  '体育课': {
    rule: '体育课是公共必修课程，一般需要修读 4 学期。本学期未选上可下学期再选，但需完成 4 学期。',
    note: '可重复选择同一位老师的课程，但课程名称需以“体育课 1”“体育课 2”等不同前缀区分。请先搜索课程；已有课程可直接阅读或补充本学期评价。自由提问区可留下问题，请勿删除其他同学的内容。'
  },
  '计算机公共课': {
    rule: '计算机课程分为 3 学期：文化基础加“九选二”（九门课程中选 2 门，每学期 1 门），“九选二”课程不可重复选择。',
    note: '请先搜索课程；已有课程可直接阅读或在“本学期课程评价”中补充。新建课程时，如提示已存在同名课程，建议先返回查看。自由提问区可留下问题，请勿删除其他同学的内容。'
  },
  '英语公共课': {
    rule: '本分类为大二英语 AB 班同学选择的口语课程；其他英语公共课为预设课程。选课需要投币。',
    note: '请先搜索课程；已有课程可直接阅读或在“本学期课程评价”中补充。同学可用“1：”“2：”区分不同评价；如新建课程名称标红，说明已有同名课程，建议先返回查看。自由提问区可留下问题，请勿删除其他同学的内容。'
  }
};

function courseCategory(course) {
  return course.category || '通识选修课';
}

function courseStatus(item) {
  return ['pending', 'approved', 'hidden'].includes(item.status) ? item.status : 'approved';
}

function statusText(status) {
  return { pending: '待审核', approved: '已公开', hidden: '已隐藏' }[courseStatus({ status })];
}

function formatDate(value) {
  const date = new Date(value);
  if (isNaN(date.getTime())) return '';
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}

// 把接口返回的课程整理为页面视图模型
function decorateCourse(course) {
  return Object.assign({}, course, {
    categoryText: courseCategory(course),
    reviewCount: (course.reviews || []).length,
    questionCount: (course.questions || []).length,
    createdAtTs: new Date(course.createdAt).getTime() || 0,
    ratingText: course.rating && course.rating.score != null ? `${course.rating.score} 推荐分` : '等待评分',
    ratingMeta: course.rating && course.rating.count ? `${course.rating.averageOverall} / 5 · ${course.rating.count} 份同学评分` : course.rating && course.rating.score != null ? '历史评价初始分 · 暂无同学评分' : '新评分将用于推荐排序',
    rankText: course.rating && course.rating.ranked ? `分类第 ${course.rating.rank} 名` : ''
  });
}

module.exports = {
  BASE_URL,
  request,
  authHeader,
  CATEGORIES,
  CATEGORY_GUIDES,
  courseCategory,
  courseStatus,
  statusText,
  formatDate,
  decorateCourse
};
