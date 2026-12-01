// Send the login form to the API and show the result without reloading the page
const form = document.querySelector('.login__form');
const message = document.querySelector('.login__message');
const submitButton = form.querySelector('.login__button');

function showMessage(text, isSuccess) {
  message.textContent = text;
  message.classList.toggle('login__message--success', isSuccess);
  message.classList.toggle('login__message--error', !isSuccess);
  message.hidden = false;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();

  const correo = form.elements.username.value.trim();
  const contrasena = form.elements.password.value;

  submitButton.disabled = true;
  try {
    const response = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ correo, contrasena })
    });
    const data = await response.json();

    if (response.ok && data.ok) {
      showMessage(data.message, true);
      window.location.assign(data.redirect || '/catalogo');
      return;
    }
    showMessage(data.message || 'No fue posible iniciar sesión.', false);
  } catch (err) {
    showMessage('No fue posible conectar con el servidor. Intenta más tarde.', false);
  } finally {
    submitButton.disabled = false;
  }
});
