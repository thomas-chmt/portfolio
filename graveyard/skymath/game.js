var questionCloud = document.getElementById('question-cloud'); // Get a reference to the question cloud
var answerClouds = document.getElementsByClassName('answer-cloud'); // Get references to all answer clouds
var plane = document.getElementById('plane'); // Get a reference to the plane

function generateQuestion() {
    var num1 = Math.floor(Math.random() * 10) + 1; // Generate a random number between 1 and 10
    var num2 = Math.floor(Math.random() * 10) + 1; // Generate another random number between 1 and 10
    
    questionCloud.textContent = num1 + ' x ' + num2 + ' = ?'; // Display the multiplication question on the question cloud
    
    var correctAnswer = num1 * num2; // Calculate the correct answer
    
    // Randomly assign the correct answer to one of the answer clouds
    var correctAnswerIndex = Math.floor(Math.random() * answerClouds.length);
    
    for (var i = 0; i < answerClouds.length; i++) {
        if (i === correctAnswerIndex) {
            answerClouds[i].textContent = correctAnswer; // If this is the correct cloud, display the correct answer
        } else {
            // Assign a random (likely incorrect) answer to the other clouds
            answerClouds[i].textContent = Math.floor(Math.random() * 100) + 1;
        }
    }
}


function setCloudPositions() {
    // Get the dimensions of the window
    var windowWidth = window.innerWidth;
    var windowHeight = window.innerHeight;

    // Calculate the center of the screen
    var centerX = windowWidth / 2;
    var centerY = windowHeight / 2;

    // Calculate the radius of the "cake slices"
    var radius = Math.min(windowWidth, windowHeight) / 4; // Adjust this value as needed

    for (var i = 0; i < answerClouds.length; i++) {
        // Calculate the angle of this "slice" (in radians)
        var angle = 2 * Math.PI * i / answerClouds.length;

        // Calculate the position of the cloud within this "slice"
        var cloudX = centerX + radius * Math.cos(angle);
        var cloudY = centerY + radius * Math.sin(angle);

        // Set the top and left CSS properties of the cloud to these values
        answerClouds[i].style.left = cloudX + 'px';
        answerClouds[i].style.top = cloudY + 'px';
    }
}



setCloudPositions();


generateQuestion(); // Generate an initial question when the game loads

// TODO: Add event listeners to move the plane towards the correct answer when clicked