export interface Recipe {
  id: string;
  title: string;
  category: string;
  description: string;
  prepTime: string;
  cookTime: string;
  servings: string;
  ingredients: string[];
  steps: string[];
  imageUrl?: string;
  sourceType: 'github' | 'url' | 'upload';
  sourceUrl?: string;
  sourceName?: string;
  githubUrl?: string;
  relatedIds?: string[];
  createdAt?: string;
}

export interface SearchRecipeResult {
  title: string;
  url: string;
  domain: string;
}

export interface ExtractedRecipeDraft {
  title: string;
  category: string;
  description: string;
  prepTime: string;
  cookTime: string;
  servings: string;
  ingredients: string[];
  steps: string[];
  imageUrl?: string;
  sourceUrl?: string;
  sourceName?: string;
  sourceType: 'url' | 'upload';
}
