const CATEGORIES = ['通识选修课', '体育课', '计算机公共课', '英语公共课'];
const PRIOR_WEIGHT = 8;
const MIN_RANKED_REVIEWS = 5;
const DEFAULT_BASELINE = 75;
const categoryOf = course => course.category || '通识选修课';
const valid = value => Number.isInteger(value) && value >= 1 && value <= 5;

function reviewScore(review) {
  const values = [review.overallRating, review.teachingRating, review.valueRating, review.recommendation];
  if (!values.every(valid)) return null;
  const normalized = values.map(value => (value - 1) * 25);
  return normalized[0] * 0.6 + normalized[1] * 0.2 + normalized[2] * 0.1 + normalized[3] * 0.1;
}

export function addRatings(courses) {
  const categoryScores = Object.fromEntries(CATEGORIES.map(category => [category, []]));
  courses.forEach(course => (course.reviews || []).forEach(review => {
    const score = reviewScore(review);
    if (score !== null) (categoryScores[categoryOf(course)] ||= []).push(score);
  }));
  const allScores = Object.values(categoryScores).flat();
  const globalBaseline = allScores.length ? allScores.reduce((sum, score) => sum + score, 0) / allScores.length : DEFAULT_BASELINE;
  const baselines = Object.fromEntries(CATEGORIES.map(category => [category, categoryScores[category].length ? categoryScores[category].reduce((sum, score) => sum + score, 0) / categoryScores[category].length : globalBaseline]));
  const rated = courses.map(course => {
    const reviews = (course.reviews || []).map(review => { const score = reviewScore(review); return score === null ? review : { ...review, score: Math.round(score * 10) / 10 }; });
    const validReviews = reviews.filter(review => reviewScore(review) !== null);
    const scores = validReviews.map(reviewScore);
    const count = scores.length;
    const initialScore = Number.isInteger(course.initialScore) && course.initialScore >= 0 && course.initialScore <= 100 ? course.initialScore : null;
    if (!count && initialScore === null) return { ...course, reviews, rating: { count: 0, ranked: false, rank: null, score: null, average: null, averageOverall: null } };
    const average = count ? scores.reduce((sum, score) => sum + score, 0) / count : null;
    const baseline = initialScore ?? baselines[categoryOf(course)];
    const score = (scores.reduce((sum, value) => sum + value, 0) + PRIOR_WEIGHT * baseline) / (count + PRIOR_WEIGHT);
    const averageOverall = count ? validReviews.reduce((sum, review) => sum + review.overallRating, 0) / count : null;
    return { ...course, reviews, rating: { count, ranked: count >= MIN_RANKED_REVIEWS, rank: null, score: Math.round(score * 10) / 10, average: count ? Math.round(average * 10) / 10 : null, averageOverall: count ? Math.round(averageOverall * 10) / 10 : null, initialScore } };
  });
  CATEGORIES.forEach(category => rated.filter(course => categoryOf(course) === category && course.rating.ranked).sort((a, b) => b.rating.score - a.rating.score || b.rating.count - a.rating.count || a.name.localeCompare(b.name, 'zh')).forEach((course, index) => { course.rating.rank = index + 1; }));
  return rated;
}

export function ratingInput(input) {
  const fields = ['overallRating', 'teachingRating', 'valueRating', 'recommendation'];
  const rating = Object.fromEntries(fields.map(field => [field, Number(input[field])]));
  return fields.every(field => valid(rating[field])) ? rating : null;
}
