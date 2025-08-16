<script setup>
// --- IMPORTS ---
import { ref, onMounted } from 'vue';
import { supabase } from './supabase';

// --- STATE MANAGEMENT ---
const session = ref(null);      // Will hold the user's session data.
const email = ref('');          // For the login/signup form
const password = ref('');       // For the login/signup form

// --- RECIPE DATA ---
const searchQuery = ref('');
const searchResults = ref([]);
const savedRecipes = ref([])

const newRecipe = ref({
  title: '',
  instructions: '',
  ingredients: ''
});

// **** PASTE THIS NEW LINE ****
const recipeImageFile = ref(null);


onMounted(() => {
  supabase.auth.onAuthStateChange((_event, _session) => {
    
    // --- STEP 1: Always update the global session state FIRST ---
    // Now the entire application knows immediately if the user is logged in or out.
    session.value = _session;

    // --- STEP 2: THEN, perform actions based on the new state ---
    // If the session we just set is not null (meaning user is now logged in)...
    if (session.value) { 
      // ...then it is safe to fetch their recipes.
      fetchSavedRecipes();
    }
    
  });
});

// --- AUTHENTICATION METHODS ---
async function signUp() {
  const { error } = await supabase.auth.signUp({ email: email.value, password: password.value });
  if (error) alert(error.message);
  else alert('Signed up! Check your email for verification.');
}

async function signIn() {
  const { error } = await supabase.auth.signInWithPassword({ email: email.value, password: password.value });
  if (error) alert(error.message);
}

async function signOut() {
  await supabase.auth.signOut();
}

async function resetPassword() {
  if (!email.value) return alert('Please enter your email.');
  const { error } = await supabase.auth.resetPasswordForEmail(email.value);
  if (error) alert(error.message);
  else alert('Password reset email sent!');
}

// --- RECIPE METHODS ---
async function searchRecipes() {
  if (searchQuery.value.trim() === '') return;
  const searchIngredient = searchQuery.value.trim().split(' ')[0];
  const url = `https://www.themealdb.com/api/json/v1/1/filter.php?i=${searchIngredient}`;
  try {
    const response = await fetch(url);
    const data = await response.json();
    searchResults.value = data.meals || [];
  } catch (error) {
    console.error("Error fetching recipes:", error);
  }
}

// Replace your old saveRecipe function with this one
async function saveRecipe(recipeSummary) {
  if (!session.value) {
    alert("You must be logged in to save a recipe!");
    return;
  }

  try {
    // --- Step 1: Fetch the FULL details for this recipe by its ID ---
    const detailUrl = `https://www.themealdb.com/api/json/v1/1/lookup.php?i=${recipeSummary.idMeal}`;
    const response = await fetch(detailUrl);
    const detailData = await response.json();
    const fullRecipe = detailData.meals[0]; // Get the single, detailed recipe object

    // --- Step 2: Extract and clean up the ingredients ---
    const ingredientsList = [];
    // The API gives us up to 20 ingredient/measure pairs (strIngredient1, strMeasure1, etc.)
    for (let i = 1; i <= 20; i++) {
      const ingredient = fullRecipe[`strIngredient${i}`];
      const measure = fullRecipe[`strMeasure${i}`];
      // If an ingredient exists and isn't an empty string, add it to our list
      if (ingredient && ingredient.trim() !== "") {
        ingredientsList.push(`${measure} ${ingredient}`);
      }
    }

    // --- Step 3: Prepare the data object for our database ---
    const newRecipe = {
      user_id: session.value.user.id,
      title: fullRecipe.strMeal,
      image_url: fullRecipe.strMealThumb,
      instructions: fullRecipe.strInstructions,
      ingredients: ingredientsList, // Save our new, clean array of ingredients
    };

    // --- Step 4: Insert the complete data into Supabase ---
    const { error } = await supabase.from("recipes").insert(newRecipe);
    
    if (error) {
      alert("Failed to save recipe. It might already be in your book.");
      console.error("Error saving recipe:", error);
    } else {
      alert(`Recipe "${newRecipe.title}" was successfully saved!`);
      // Optional: you could re-fetch saved recipes here too for instant update
      // await fetchSavedRecipes();
    }

  } catch (error) {
    alert("An error occurred while fetching recipe details.");
    console.error("Detail fetch or save error:", error);
  }
}

async function fetchSavedRecipes() {
  const { data, error } = await supabase.from('recipes').select('*').eq('user_id', session.value.user.id);
  if (error) alert(error.message);
  else savedRecipes.value = data;
}

async function deleteRecipe(recipeId) {
  if (!confirm("Are you sure?")) return;
  const { error } = await supabase.from('recipes').delete().eq('id', recipeId);
  if (error) alert(error.message);
  else {
    savedRecipes.value = savedRecipes.value.filter(r => r.id !== recipeId);
    alert('Recipe deleted!');
  }
}

// **** PASTE THIS NEW FUNCTION ****
function handleFileChange(event) {
  // This function grabs the selected file from the input and stores it in our ref
  recipeImageFile.value = event.target.files[0];
}

// **** DELETE your old createNewRecipe function and REPLACE it with this one ****
async function createNewRecipe() {
  // 1. Validation: Check for a title and an image file
  if (!newRecipe.value.title || !recipeImageFile.value) {
    alert("Please provide a title and select an image file.");
    return;
  }

  let imageUrl = null; // A variable to hold the final image URL

  try {
    // --- STEP A: UPLOAD THE IMAGE to Supabase Storage ---
    const file = recipeImageFile.value;
    const fileName = `${Date.now()}_${file.name}`; // Create a unique name for the file
    
    const { data: uploadData, error: uploadError } = await supabase.storage
      .from('recipe-images') // The name of your bucket
      .upload(fileName, file);

    if (uploadError) throw uploadError; // If upload fails, stop and go to catch block
    
    // --- STEP B: GET THE PUBLIC URL of the uploaded image ---
    const { data: urlData } = supabase.storage
      .from('recipe-images')
      .getPublicUrl(fileName);
    
    imageUrl = urlData.publicUrl;

    // --- STEP C: PREPARE and save the recipe data to the DATABASE ---
    const recipeToSave = {
      user_id: session.value.user.id,
      title: newRecipe.value.title,
      instructions: newRecipe.value.instructions,
      ingredients: newRecipe.value.ingredients.split('\n'),
      image_url: imageUrl, // Save the public URL in our database
    };
    
    const { error: insertError } = await supabase.from("recipes").insert(recipeToSave);
    
    if (insertError) throw insertError;

    // --- SUCCESS & CLEANUP ---
    await fetchSavedRecipes();
    newRecipe.value = { title: '', instructions: '', ingredients: '' };
    recipeImageFile.value = null; 
    document.getElementById('newImage').value = null; // Manually reset the file input field
    
    alert("Your new recipe was saved successfully!");

  } catch (error) {
    console.error("Error creating new recipe:", error.message);
    alert("Sorry, we couldn't save your new recipe.");

    // If something failed, try to delete the image if it was already uploaded
    if (imageUrl) {
      const fileName = imageUrl.split('/').pop();
      await supabase.storage.from('recipe-images').remove([fileName]);
    }
  }
  // If we reach here, it means everything went well
  
  // Prepare the data object for Supabase
  const recipeToSave = {
    user_id: session.value.user.id,
    title: newRecipe.value.title,
    instructions: newRecipe.value.instructions,
    ingredients: newRecipe.value.ingredients.split('\n'), // Splits text into an array
  };

  // Insert the data into Supabase
  const { data, error } = await supabase.from("recipes").insert(recipeToSave);

  if (error) {
    console.error("Error creating new recipe:", error.message);
    alert("Sorry, we couldn't save your new recipe.");
  } else {
    // Re-fetch saved recipes to instantly update the list
    await fetchSavedRecipes();

    // Clear the form for the next entry
    newRecipe.value = { title: '', instructions: '', ingredients: '' };
    
    alert("Your new recipe was saved successfully!");
  }
}

// This will hold the recipe the user clicks on. Starts as null.
const selectedRecipe = ref(null);
// This is the on/off switch for the modal.
const showModal = ref(false);

function openModal(recipe) {
  // Set the reactive variable to the recipe object that was passed in
  selectedRecipe.value = recipe;
  // Set the reactive variable to true, which will make the modal appear
  showModal.value = true;
}

function closeModal() {
  // Set the reactive variable to false, which will hide the modal
  showModal.value = false;
  // It's good practice to clear the data when the modal is closed
  selectedRecipe.value = null;
}
</script>

<template>
  <div class="bg-gray-800 text-white min-h-screen p-8">
      
      <!-- ===== Logged-In View ===== -->
      <!-- This 'v-if' will show the entire logged-in section ONLY when a session exists -->
      <div v-if="session" class="space-y-12">
      
        <div class="text-center">
          
          <!-- **** IMPORTANT SAFETY CHECK **** -->
          <!-- This inner 'v-if' prevents the app from crashing by ensuring session.user exists before trying to read session.user.email -->
          <p v-if="session.user">Welcome, {{ session.user.email }}</p>
          
          <button @click="signOut" class="bg-red-500 hover:bg-red-700 text-white font-bold py-2 px-4 rounded mt-4">
            Log Out
          </button>
        </div>

        <!-- **** "ADD YOUR OWN RECIPE" FORM **** -->
<div class="max-w-xl mx-auto p-6 bg-gray-700 rounded-lg">
  <h2 class="text-2xl font-bold mb-4 text-center">Add Your Own Recipe</h2>
  <div class="space-y-4">
    <div>
      <label for="newTitle" class="block mb-2 text-sm font-medium">Title:</label>
      <input v-model="newRecipe.title" type="text" id="newTitle" placeholder="My Famous Chili" class="w-full p-2 rounded bg-gray-600 border border-gray-500">
    </div>
    <!-- **** NEW IMAGE UPLOAD FIELD **** -->
     <div>
  <label for="newImage" class="block mb-2 text-sm font--medium">Image:</label>
  <input 
    @change="handleFileChange" 
    type="file" 
    id="newImage" 
    accept="image/png, image/jpeg" 
    class="block w-full text-sm text-gray-400 file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:font-semibold file:bg-violet-50 file:text-violet-700 hover:file:bg-violet-100"
  />
</div>
    <div>
      <label for="newInstructions" class="block mb-2 text-sm font-medium">Instructions:</label>
      <textarea v-model="newRecipe.instructions" id="newInstructions" rows="4" placeholder="1. Brown the beef..." class="w-full p-2 rounded bg-gray-600 border border-gray-500"></textarea>
    </div>
    <div>
      <label for="newIngredients" class="block mb-2 text-sm font-medium">Ingredients (one per line):</label>
      <textarea v-model="newRecipe.ingredients" id="newIngredients" rows="4" placeholder="1 lb Ground Beef&#10;1 can Kidney Beans" class="w-full p-2 rounded bg-gray-600 border border-gray-500"></textarea>
    </div>
    <div class="text-center">
      <button @click="createNewRecipe" class="bg-teal-500 hover:bg-teal-700 text-white font-bold py-2 px-6 rounded">
        Save Custom Recipe
      </button>
    </div>
  </div>
</div>

        <!-- Recipe Search Section -->
        <div class="max-w-2xl mx-auto">
          <h2 class="text-2xl font-bold mb-4 text-center">Find a Recipe</h2>
          <div class="flex gap-2">
            <input v-model="searchQuery" @keyup.enter="searchRecipes" type="text" placeholder="Search by ONE main ingredient (e.g., Beef)" class="w-full p-2 rounded bg-gray-700 border border-gray-600">
            <button @click="searchRecipes" class="bg-purple-500 hover:bg-purple-700 text-white font-bold py-2 px-4 rounded">Search</button>
          </div>
          <div v-if="searchResults.length > 0" class="mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            <div v-for="recipe in searchResults" :key="recipe.idMeal" class="bg-gray-700 rounded-lg p-4 text-left">
              <img :src="recipe.strMealThumb" alt="Recipe Image" class="w-full h-40 object-cover rounded-md mb-4">
              <h3 class="text-lg font-semibold">{{ recipe.strMeal }}</h3>
              <button @click="saveRecipe(recipe)" class="bg-green-500 hover:bg-green-700 text-white font-bold py-1 px-3 rounded mt-4 text-sm">Save to My Book</button>
            </div>
          </div>
        </div>

        <!-- My Saved Recipes Section -->
        <div class="max-w-4xl mx-auto">
          <hr class="border-gray-600 my-8">
          <h2 class="text-2xl font-bold mb-4 text-center">My Saved Recipes</h2>
          <div class="text-center">
            <button @click="fetchSavedRecipes" class="bg-blue-500 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded mb-6">Fetch My Recipes</button>
          </div>
          <div v-if="savedRecipes.length > 0" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            <div @click="openModal(recipe)" v-for="recipe in savedRecipes" :key="recipe.id" class="bg-gray-700 rounded-lg p-4 text-left hover:bg-gray-600 cursor-pointer transition-colors">
              <img :src="recipe.image_url" alt="Recipe Image" class="w-full h-40 object-cover rounded-md mb-4">
              <h3 class="text-lg font-semibold">{{ recipe.title }}</h3>
              <button @click.stop="deleteRecipe(recipe.id)" class="bg-red-500 hover:bg-red-700 text-white font-bold py-1 px-3 rounded mt-4 text-sm">Delete</button>
            </div>
          </div>
          <p v-else class="text-center text-gray-400">You haven't saved any recipes yet.</p>
        </div>
      </div>
      
      <!-- ===== Logged-Out View (Authentication Form) ===== -->
      <!-- This 'v-else' shows the login form if 'session' is null -->
      <div v-else class="max-w-md mx-auto">
        <h1 class="text-4xl font-bold text-center text-green-400 mb-8">Recipe Book</h1>
        <div class="mb-4">
          <label for="email" class="block mb-2">Email:</label>
          <input v-model="email" type="email" id="email" class="w-full p-2 rounded bg-gray-700 border border-gray-600">
        </div>
        <div class="mb-4">
          <label for="password" class="block mb-2">Password:</label>
          <input v-model="password" type="password" id="password" class="w-full p-2 rounded bg-gray-700 border border-gray-600">
        </div>
        <div class="flex flex-wrap gap-4 justify-center">
          <button @click="signUp" class="bg-green-500 hover:bg-green-700 text-white font-bold py-2 px-4 rounded">Sign Up</button>
          <button @click="signIn" class="bg-blue-500 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded">Sign In</button>
          <button @click="resetPassword" class="bg-gray-500 hover:bg-gray-700 text-white font-bold py-2 px-4 rounded">Forgot Password?</button>
        </div>
      </div>
      <!-- **** ADD THIS NEW MODAL SECTION AT THE BOTTOM **** -->
    <div v-if="showModal" class="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center p-4 z-50">
      <div class="bg-gray-700 max-w-2xl w-full rounded-lg p-6 max-h-full overflow-y-auto">
        <!-- We add a v-if here to make sure we don't try to read a null recipe -->
        <div v-if="selectedRecipe">
          <h2 class="text-3xl font-bold mb-4">{{ selectedRecipe.title }}</h2>
          <img :src="selectedRecipe.image_url" v-if="selectedRecipe.image_url" alt="Recipe Image" class="w-full h-64 object-cover rounded-md mb-6">
          
          <div class="space-y-6">
            <div>
              <h3 class="text-xl font-semibold mb-2 border-b border-gray-500 pb-2">Ingredients:</h3>
              <ul class="list-disc list-inside space-y-1 text-gray-300">
                <!-- Loop through the ingredients array -->
                <li v-for="(ingredient, index) in selectedRecipe.ingredients" :key="index">
                  {{ ingredient }}
                </li>
              </ul>
            </div>

            <div>
              <h3 class="text-xl font-semibold mb-2 border-b border-gray-500 pb-2">Instructions:</h3>
              <p class="text-gray-300 whitespace-pre-wrap">{{ selectedRecipe.instructions }}</p>
            </div>
          </div>

          <div class="text-center mt-8">
            <button @click="closeModal" class="bg-gray-500 hover:bg-gray-600 text-white font-bold py-2 px-6 rounded">
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
    <!-- **** END OF NEW MODAL SECTION **** -->


  </div>
</template>