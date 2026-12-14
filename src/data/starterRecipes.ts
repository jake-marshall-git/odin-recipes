import type { Recipe } from '../types';

export const GITHUB_REPO_SLUG = 'jake-marshall-git/odin-recipes';
export const GITHUB_REPO_URL = 'https://github.com/jake-marshall-git/odin-recipes';

export const STARTER_RECIPES: Recipe[] = [
  {
    id: 'github-ribs',
    title: 'BBQ Smoked Ribs',
    category: 'Mains',
    description:
      "This recipe is designed to give you fall-off-the-bone ribs every single time, while also teaching you some tweaks that you can make depending on your preferences. You'll be using the traditional 3-2-1 method, smoking low and slow at anywhere from 225-250 degrees for a total of roughly 6 hours. The 3-2-1 method goes like this: 3 hours unwrapped on the rack, 2 hours wrapped in butcher paper, then 1 hour unwrapped with sauce.\n\nWithin that structure some things can change, starting with your choice of rib. Baby Back ribs are meatier and jucier, often requiring a slightly longer cook time. The longer cook makes that 2-hour section all the more important, where we'll reintroduce some moisture to the meat. St. Louis ribs are a flatter and thinner (but also fattier) cut and are better suited to the fall-off-the-bone style that people look for. The extra fat also gives us some wiggle room with lost moisture while smoking, and are more accomodating to quicker cooks. The final hour with sauce is optional depending on whether or not you like to keep your ribs dry-rub only. If that's the case, after pulling from the butcher paper look at the bones. If they're sticking out an inch or so, the ribs are done and ready to serve.",
    prepTime: '20 mins',
    cookTime: '6 hrs',
    servings: '1 rack',
    ingredients: [
      '1 rack of St. Louis or Baby Back ribs',
      'Your favorite BBQ rub (or use our BBQ Rub)',
      'Butcher paper (you can use aluminum foil, but butcher paper is much better)',
      '1/4 cup brown sugar',
      '1 tbsp butter',
      '(optional) Your favorite BBQ sauce (or use our Vinegary BBQ Sauce)',
    ],
    steps: [
      'Take the ribs out of the fridge, making sure they reach room temperature before cooking.',
      "Preheat your smoker to 225-250 degrees, using your favorite smoking wood. — I prefer Apple or Cherry for ribs, depeding on the sauce you're using. Apple goes best with more vinegary sauces, while Cherry works best with sweeter sauces/rubs.",
      'Pat the ribs dry with a paper towel',
      'On the underside of the rib, use the sharp point of a knife to remove the membrane (this may already have been removed)',
      'Generously coat the ribs on both sides with the rub.',
      'Add ribs to the smoker and let sit for 3 hours, monitoring temperature and wood as usual.',
      'Remove ribs from the smoker and wrap in butcher paper, following the instructions below, then place back on the smoker for 2 hours. — Before wrapping the ribs, spread the 1/4 cup of brown sugar flat on the butcher paper. Cut the 1 tbsp of butter into 3-4 pieces and distribute on top of the brown sugar Place the ribs on top of the butter, top-side down (bone side up) Wrap (there are many videos on how to wrap properly if this is your first time)',
      'Remove ribs from the wrap, and brush sauce on both sides. Place back on smoker for 1 hour. — If ribs look done after removing from the wrap, you can cut this step down to 30 minutes, giving just enough time for the sauce to really adhere to the meat and turn into a glaze.',
      "Slice and serve, using the sharpest knife you have to ensure the meat doesn't fall off the bone while slicing.",
    ],
    imageUrl: '/assets/ribs.jpg',
    sourceType: 'github',
    sourceUrl: `${GITHUB_REPO_URL}/blob/main/recipes/ribs.html`,
    sourceName: GITHUB_REPO_SLUG,
    relatedIds: ['github-bbq-rub', 'github-bbq-sauce'],
  },
  {
    id: 'github-bbq-rub',
    title: 'BBQ Rub',
    category: 'Rubs & Sauces',
    description:
      'This BBQ rub works best with pork, but is great on chicken or beef. The main ingredient is brown sugar, but has a slight kick as well. Double or triple the recipe for larger cooks or to store for later, but keep in mind the brown sugar may start to clump up over time.',
    prepTime: '5 mins',
    cookTime: '0 mins',
    servings: '1 batch',
    ingredients: [
      '1/2 cup brown sugar',
      '1/4 cup paprika',
      '1 tbsp: salt, chili powder, garlic powder, onion powder',
      '1 tsp: cayenne pepper, cumin, ground mustard (mustard powder)',
    ],
    steps: [
      'In a mixing bowl, add brown sugar first.',
      'Add the rest of the ingredients, stirring with a whisk until fully mixed.',
      'Only use as much as you need, storing the remaining rub in mason jar or tightly sealed container. Brown sugar will clump up over time.',
    ],
    imageUrl: '/assets/rub.jpg',
    sourceType: 'github',
    sourceUrl: `${GITHUB_REPO_URL}/blob/main/recipes/bbq-rub.html`,
    sourceName: GITHUB_REPO_SLUG,
  },
  {
    id: 'github-bbq-sauce',
    title: 'Vinegary BBQ Sauce',
    category: 'Rubs & Sauces',
    description:
      "This recipe uses a lot of apple cider vinegar, so isn't as sweet as your regular store-bought BBQ sauce. The ingredients listed are the baseline, however you're free to add extras of anything listed to enhance certain flavors. I tend to do it every time because the sauce never comes out the same way twice for me.",
    prepTime: '5 mins',
    cookTime: '20 mins',
    servings: '1 batch',
    ingredients: [
      '1 28 oz can (3.5 cups) tomato puree (or tomato sauce)',
      '2 1/2 tbsp garlic powder',
      '1 tbsp onion powder',
      '1 cup brown sugar',
      '1 cup apple cider vinegar',
      '1/2 cup tomato paste',
      '1/2 cup Worcestershire sauce',
      '2 1/2 tsp salt',
      '1 tsp ground black pepper',
      '1/2 tsp hot sauce, or to taste',
    ],
    steps: [
      'Combine tomato puree, apple cider vinegar, and Worcestershire sauce in a pot over medium heat.',
      'Stir in remaining ingredients.',
      'Bring to a boil, then lower heat and let simmer for 20 minutes.',
      'Taste, and add incredients if necessary; brown sugar for more sweet, vinegar for more tang, hot sauce for more spice. Try to refrain from adding any more tomato paste or Worcestershire sauce. With these two ingredients, a little goes a long way and can change the sauce more than is intended.',
    ],
    imageUrl: '/assets/sauce.jpg',
    sourceType: 'github',
    sourceUrl: `${GITHUB_REPO_URL}/blob/main/recipes/bbq-sauce.html`,
    sourceName: GITHUB_REPO_SLUG,
  },
];
