const CATEGORIES = ['通识选修课', '体育课', '计算机公共课', '英语公共课'];
const PRIOR_WEIGHT = 8;
const MIN_RANKED_REVIEWS = 5;
const DEFAULT_BASELINE = 75;

function courseCategory(course) {
  return course.category || '通识选修课';
}

function validRating(value) {
  return Number.isInteger(value) && value >= 1 && value <= 5;
}

function reviewScore(review) {
  const values = [review.overallRating, review.teachingRating, review.valueRating, review.recommendation];
  if (!values.every(validRating)) return null;
  const normalized = values.map(value => (value - 1) * 25);
  return normalized[0] * 0.6 + normalized[1] * 0.2 + normalized[2] * 0.1 + normalized[3] * 0.1;
}

function addRatings(courses) {
  const categoryScores = Object.fromEntries(CATEGORIES.map(category => [category, []]));
  for (const course of courses) {
    for (const review of course.reviews || []) {
      const score = reviewScore(review);
      if (score !== null) (categoryScores[courseCategory(course)] ||= []).push(score);
    }
  }
  const allScores = Object.values(categoryScores).flat();
  const globalBaseline = allScores.length ? allScores.reduce((sum, score) => sum + score, 0) / allScores.length : DEFAULT_BASELINE;
  const baselines = Object.fromEntries(CATEGORIES.map(category => {
    const scores = categoryScores[category];
    return [category, scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : globalBaseline];
  }));

  const rated = courses.map(course => {
    const reviews = (course.reviews || []).map(review => {
      const score = reviewScore(review);
      return score === null ? review : { ...review, score: Math.round(score * 10) / 10 };
    });
    const scores = reviews.map(review => reviewScore(review)).filter(score => score !== null);
    const count = scores.length;
    const initialScore = Number.isInteger(course.initialScore) && course.initialScore >= 0 && course.initialScore <= 100 ? course.initialScore : null;
    if (!count && initialScore === null) return { ...course, reviews, rating: { count: 0, ranked: false, rank: null, score: null, average: null, averageOverall: null } };
    const average = count ? scores.reduce((sum, score) => sum + score, 0) / count : null;
    const overallValues = reviews.filter(review => reviewScore(review) !== null).map(review => review.overallRating);
    const baseline = initialScore ?? baselines[courseCategory(course)];
    const score = (scores.reduce((sum, value) => sum + value, 0) + PRIOR_WEIGHT * baseline) / (count + PRIOR_WEIGHT);
    return { ...course, reviews, rating: { count, ranked: count >= MIN_RANKED_REVIEWS, rank: null, score: Math.round(score * 10) / 10, average: count ? Math.round(average * 10) / 10 : null, averageOverall: count ? Math.round(overallValues.reduce((sum, value) => sum + value, 0) / count * 10) / 10 : null, initialScore } };
  });

  for (const category of CATEGORIES) {
    const eligible = rated.filter(course => courseCategory(course) === category && course.rating.ranked).sort((a, b) => b.rating.score - a.rating.score || b.rating.count - a.rating.count || a.name.localeCompare(b.name, 'zh'));
    eligible.forEach((course, index) => { course.rating.rank = index + 1; });
  }
  return rated;
}

function ratingInput(input) {
  const fields = ['overallRating', 'teachingRating', 'valueRating', 'recommendation'];
  const rating = Object.fromEntries(fields.map(field => [field, Number(input[field])]));
  return fields.every(field => validRating(rating[field])) ? rating : null;
}

module.exports = { addRatings, ratingInput, reviewScore, PRIOR_WEIGHT, MIN_RANKED_REVIEWS };
