const giftGrid = document.querySelector("#gift-grid");
const emptyState = document.querySelector("#empty-state");
const statusBar = document.querySelector("#status-bar");
const template = document.querySelector("#gift-card-template");
const guestStorageKey = "gabrielShowerGuestName";

let guestName = localStorage.getItem(guestStorageKey) || "";
let gifts = [];

const setStatus = (message = "", type = "info") => {
  statusBar.textContent = message;
  statusBar.classList.toggle("is-error", type === "error");
};

const formatAvailable = (remaining) => {
  if (remaining === 1) return "1 disponible";
  return `${remaining} disponibles`;
};

const toggleLoading = (card, isLoading) => {
  const confirmButton = card.querySelector(".confirm-button");
  confirmButton.disabled = isLoading;
  confirmButton.textContent = isLoading ? "Separando" : "Confirmar";
};

const closeOtherForms = (activeCard) => {
  giftGrid.querySelectorAll(".gift-card").forEach((card) => {
    if (card !== activeCard) {
      card.querySelector(".confirm-form").hidden = true;
      card.querySelector(".reserve-button").hidden = false;
    }
  });
};

const renderGifts = () => {
  giftGrid.replaceChildren();
  emptyState.hidden = gifts.length > 0;

  gifts.forEach((gift) => {
    const card = template.content.firstElementChild.cloneNode(true);
    const title = card.querySelector("h3");
    const pill = card.querySelector(".quantity-pill");
    const referenceLink = card.querySelector(".reference-link");
    const reserveButton = card.querySelector(".reserve-button");
    const confirmForm = card.querySelector(".confirm-form");
    const guestNameInput = card.querySelector(".guest-name-input");

    title.textContent = gift.name;
    pill.textContent = formatAvailable(gift.remaining);
    referenceLink.href = gift.link || "#";
    referenceLink.hidden = !gift.link;
    guestNameInput.value = guestName;

    reserveButton.addEventListener("click", () => {
      closeOtherForms(card);
      reserveButton.hidden = true;
      confirmForm.hidden = false;
      guestNameInput.focus();
    });

    confirmForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const currentName = guestNameInput.value.trim();
      if (!currentName) {
        guestNameInput.focus();
        setStatus("Ingresa tu nombre para separar un regalo.", "error");
        return;
      }

      guestName = currentName;
      localStorage.setItem(guestStorageKey, guestName);
      toggleLoading(card, true);

      try {
        const response = await fetch("/api/reserve", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            guestName,
            giftId: gift.id
          })
        });
        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.message || "No se pudo separar el regalo.");
        }

        setStatus(`${gift.name} quedó separado a nombre de ${guestName}.`);
        await loadGifts();
      } catch (error) {
        setStatus(error.message, "error");
      } finally {
        toggleLoading(card, false);
      }
    });

    giftGrid.append(card);
  });
};

const loadGifts = async () => {
  setStatus("Cargando regalos disponibles...");
  try {
    const response = await fetch("/api/gifts", { cache: "no-store" });
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "No se pudieron cargar los regalos.");
    }

    gifts = data.gifts;
    renderGifts();
    setStatus(gifts.length ? `${gifts.length} opciones disponibles.` : "");
  } catch (error) {
    setStatus(error.message, "error");
  }
};

loadGifts();
