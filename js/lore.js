(function () {
  'use strict';
  window.Abismo = window.Abismo || {};

  const CHAPTERS = {
    1: {
      title: 'El primer frío',
      enter: 'Las hogueras de arriba se apagaron de abajo arriba. El Concilio te manda al pozo: la ceniza sube por los brocales y una partida anterior, la del Caído, no volvió. No buscas una reliquia de rey. Buscas por qué el Abismo respira.',
      close: 'El guardián de este piso no cuidaba presos. Cuidaba el silencio. Bajo sus llaves oyes, por primera vez, cómo algo ensaya un nombre.'
    },
    2: {
      title: 'Voces en el musgo',
      enter: 'Las galerías recuerdan voces. El musgo repite sílabas del Caído. Si alimentas la brasa de aquí, el pozo te conoce mejor. Si la ahogas, las hogueras de la ciudad quizá no vuelvan.',
      close: 'La matriarca de este piso decía el nombre del Caído como si fuera una llave. La garganta ya no está vacía: tiene un gozne.'
    },
    3: {
      title: 'La biblioteca de huesos',
      enter: 'El osario está ordenado. Alguien archivó a los muertos para aprender cómo se llaman los vivos. Si dices tu nombre, la boca lo guarda. Si callas, te cobra en carne.',
      close: 'El inquisidor no quería tu vida. Quería tu nombre en limpio. Más abajo, la boca espera a quien lo pronuncie o a quien lo selle.'
    },
    4: {
      title: 'La boca',
      enter: 'El santuario no es un templo. Es el paladar. El Caído no murió: se quedó de gozne para que la ciudad siguiera teniendo fuego. Ahora la boca quiere otro.',
      close: 'La boca se cierra o se cambia de diente. Lo que hayas dicho, alimentado o sellado decide si subes, si te quedas, o si el pozo cae detrás de ti.'
    }
  };

  function ch(label, hint, fx, extra) {
    return Object.assign({ label: label, hint: hint, fx: fx }, extra || {});
  }

  const EVENTS = [
    { id: 'eco_nombre', theme: 'abismo', title: 'El pozo ensaya tu nombre', text: 'Algo abajo prueba sílabas hasta que una se te parece.', fragment: 'La boca aprende nombres antes de tragar.', floors: [1, 2, 3, 4],
      choices: [
        ch('Decirlo', 'Queda dicho. Ganas experiencia y una maldición breve.', [{ kind: 'xp', n: 3 }, { kind: 'curse' }], { flag: ['nombre', 'dicho'] }),
        ch('Callar', 'Te cobra en carne.', [{ kind: 'dmg', n: 2 }], { flag: ['nombre', 'callado'] }),
        ch('Que lo diga el Cenizero', 'Si esa clase está en el grupo, no duele.', [{ kind: 'xp', n: 2 }], { needClass: 'cenizero', flag: ['nombre', 'dicho'] })
      ] },
    { id: 'eco_pacto', theme: 'abismo', title: 'Oferta del gozne', text: 'Una voz ofrece aguantar la ciudad si tú aguantas el pozo.', fragment: 'El Caído aceptó ser gozne. La ciudad le debe el fuego.', floors: [2, 3, 4],
      choices: [
        ch('Abrir el pacto', 'Oro y una deuda.', [{ kind: 'gold', n: 5 }, { kind: 'curse' }], { flag: ['pacto', 'abierto'] }),
        ch('Sellarlo', 'Duele y te deja limpio.', [{ kind: 'dmg', n: 3 }], { flag: ['pacto', 'sellado'] }),
        ch('Que lo lea el Tejedor', 'Si está, el sello no te muerde.', [{ kind: 'xp', n: 3 }], { needClass: 'tejedor', flag: ['pacto', 'sellado'] })
      ] },
    { id: 'eco_brasa', theme: 'abismo', title: 'La brasa que queda', text: 'Una brasa viva pide comida o que la apagues con la mano.', fragment: 'Ahogar la brasa del pozo apaga también los hogares de arriba.', floors: [1, 2, 3],
      choices: [
        ch('Alimentarla', 'Das una ración. La brasa crece.', [{ kind: 'feed' }], { flag: ['brasa', 'alimentada'] }),
        ch('Ahogarla', 'La apagas. El piso se enfría.', [{ kind: 'dmg', n: 2 }, { kind: 'gold', n: 2 }], { flag: ['brasa', 'ahogada'] }),
        ch('Que la cuide la Boticaria', 'Si está, la brasa cura en vez de cobrar.', [{ kind: 'heal', n: 4 }], { needClass: 'boticaria', flag: ['brasa', 'alimentada'] })
      ] },
    { id: 'eco_brasa_luego', theme: 'abismo', title: 'La brasa te reconoce', text: 'La que alimentaste pregunta si vas a quedarte cuando la boca cierre.', need: { brasa: 'alimentada' }, fragment: 'Quien alimenta la brasa del pozo acaba oliendo a hogar.', floors: [2, 3, 4],
      choices: [
        ch('Prometer volver', 'Experiencia.', [{ kind: 'xp', n: 3 }]),
        ch('Pedirle fuego prestado', 'Daño permanente y una quemadura.', [{ kind: 'dmgstat', n: 1 }, { kind: 'dmg', n: 2 }])
      ] },
    { id: 'eco_deuda', theme: 'abismo', title: 'La deuda del gozne', text: 'El pacto abierto quiere otro pago: oro o un dedo de vida.', need: { pacto: 'abierto' }, fragment: 'Un pacto con la boca no se salda con una sola moneda.', floors: [3, 4],
      choices: [
        ch('Pagar 4 de oro', 'Si te alcanza.', [{ kind: 'toll', n: 4 }]),
        ch('Pagar en carne', 'Tres de vida.', [{ kind: 'dmg', n: 3 }])
      ] },
    { id: 'eco_callado', theme: 'abismo', title: 'El silencio tiene precio', text: 'Callaste el nombre. El piso te lo recuerda en cada esquina.', need: { nombre: 'callado' }, fragment: 'Callar el nombre no lo borra. Solo lo encarece.', floors: [2, 3, 4],
      choices: [
        ch('Aguantar', 'Vida a cambio de oro.', [{ kind: 'dmg', n: 2 }, { kind: 'gold', n: 4 }]),
        ch('Decirlo ahora', 'Rompes el silencio.', [{ kind: 'curse' }, { kind: 'xp', n: 2 }], { flag: ['nombre', 'dicho'] })
      ] },
    { id: 'eco_piel', theme: 'clases', title: 'La piel oye primero', text: 'Tu otra forma rasca por dentro. El pozo la saluda como si ya hubiera bajado.', classId: 'pielcambiante', fragment: 'La Pielcambiante baja dos veces: una con cara, otra con hollín.', floors: [1, 2, 3, 4],
      choices: [
        ch('Dejarla salir un instante', 'Curas y el medidor, si existe, se entera.', [{ kind: 'heal', n: 3 }, { kind: 'torment', n: 1 }]),
        ch('Sujetarla', 'Duele y ganas temple.', [{ kind: 'dmg', n: 1 }, { kind: 'xp', n: 2 }])
      ] },
    { id: 'eco_polilla', theme: 'mascotas', title: 'Polilla en la grieta', text: 'Una polilla de ceniza cabe en la raja del muro. Puede seguirte o delatar una trampa.', fragment: 'Las polillas del pozo anidan donde el suelo miente.', floors: [1, 2, 3],
      choices: [
        ch('Dejar que se pose', 'Te sigue.', [{ kind: 'pet', id: 'polilla' }]),
        ch('Espantarla hacia la trampa', 'Revela el piso.', [{ kind: 'reveal' }, { kind: 'xp', n: 1 }])
      ] },
    { id: 'eco_larva', theme: 'mascotas', title: 'Larva en el umbral', text: 'Una larva gorda duerme en el dintel. Amortigua golpes o se come una ración.', fragment: 'La larva del umbral come miedo y devuelve piel.', floors: [1, 2, 3],
      choices: [
        ch('Llevártela', 'Te sigue. Te roza al subir.', [{ kind: 'pet', id: 'larva' }, { kind: 'dmg', n: 1 }]),
        ch('Darle de comer', 'Una ración, y cura.', [{ kind: 'feed' }, { kind: 'heal', n: 3 }])
      ] },
    { id: 'eco_brasa_viva', theme: 'mascotas', title: 'Chispa con patas', text: 'Una brasa se ha puesto a caminar. Quiere un hogar o un enemigo.', fragment: 'La brasa domada es fuego que aprendió a seguir.', floors: [2, 3, 4],
      choices: [
        ch('Adoptarla', 'Te sigue.', [{ kind: 'pet', id: 'brasa' }]),
        ch('Lanzarla al pasillo', 'Oro fundido, y angustia si hay ladera.', [{ kind: 'gold', n: 3 }, { kind: 'torment', n: 1 }])
      ] },
    { id: 'eco_cenizero', theme: 'clases', title: 'Hombrera contra el muro', text: 'Un derrumbe pide un hombro ancho.', fragment: 'El Cenizero no lee el pozo: lo aguanta.', floors: [1, 2, 3],
      choices: [
        ch('Empujar', 'Si el Cenizero está, pasas y curas.', [{ kind: 'heal', n: 3 }, { kind: 'xp', n: 1 }], { needClass: 'cenizero' }),
        ch('Rodear', 'Tirada.', [], { roll: true, outcomes: [
          { min: 4, text: 'Pasas.', fx: [{ kind: 'xp', n: 1 }] },
          { min: 1, text: 'Te cae polvo.', fx: [{ kind: 'dmg', n: 2 }, { kind: 'trap' }] }
        ] })
      ] },
    { id: 'eco_rastreo', theme: 'clases', title: 'Huella del Caído', text: 'Hay un rastro viejo. Alguien bajó antes y no subió.', fragment: 'La Rastreacriptas lee lo que el Caído no quiso dejar escrito.', floors: [1, 2, 3],
      choices: [
        ch('Leer la huella', 'Si la Rastreacriptas está, oro y experiencia.', [{ kind: 'gold', n: 3 }, { kind: 'xp', n: 2 }], { needClass: 'rastreacriptas' }),
        ch('Pisotearla', 'La borras. El piso se enfada.', [{ kind: 'torment', n: 1 }, { kind: 'dmg', n: 1 }])
      ] },
    { id: 'eco_tejedor', theme: 'clases', title: 'Margen escrito', text: 'Un códice a medio quemar aún tiene una frase viva.', fragment: 'El Tejedor cose márgenes para que la boca no lea del todo.', floors: [1, 2, 3, 4],
      choices: [
        ch('Coser la frase', 'Si el Tejedor está, ganas un pergamino.', [{ kind: 'scroll' }], { needClass: 'tejedor' }),
        ch('Quemarla', 'Experiencia y una maldición corta.', [{ kind: 'xp', n: 2 }, { kind: 'curse' }])
      ] },
    { id: 'eco_boticaria', theme: 'clases', title: 'Vapor que cura mal', text: 'Un alambique olvidado sigue goteando.', fragment: 'La Boticaria distingue el vapor que cura del que pide nombre.', floors: [1, 2, 3],
      choices: [
        ch('Filtrarlo', 'Si la Boticaria está, poción y cura.', [{ kind: 'potion' }, { kind: 'heal', n: 2 }], { needClass: 'boticaria' }),
        ch('Beberlo crudo', 'Tirada.', [], { roll: true, outcomes: [
          { min: 5, text: 'Sabe a cura.', fx: [{ kind: 'heal', n: 4 }] },
          { min: 1, text: 'Sabe a pozo.', fx: [{ kind: 'poison' }, { kind: 'dmg', n: 1 }] }
        ] })
      ] },
    { id: 'eco_vigia', theme: 'clases', title: 'Polvo que señala', text: 'El hollín del suelo dibuja una flecha que no estaba.', fragment: 'El Vigía no adivina: lee el polvo que otros pisan.', floors: [1, 2, 3],
      choices: [
        ch('Seguir la flecha', 'Si el Vigía está, revela trampas.', [{ kind: 'reveal' }, { kind: 'xp', n: 1 }], { needClass: 'vigia' }),
        ch('Borrar la flecha', 'Oro escondido debajo, y un rasguño.', [{ kind: 'gold', n: 2 }, { kind: 'dmg', n: 1 }])
      ] },
    { id: 'eco_centinela', theme: 'clases', title: 'Dintel cansado', text: 'El marco de una puerta aguanta solo por costumbre.', fragment: 'La Centinela sostiene lo que el pozo quiere dejar caer.', floors: [1, 2, 3],
      choices: [
        ch('Apuntalar', 'Si la Centinela está, no hay caída.', [{ kind: 'xp', n: 2 }, { kind: 'food', n: 1 }], { needClass: 'centinela' }),
        ch('Pasar corriendo', 'Tirada.', [], { roll: true, outcomes: [
          { min: 4, text: 'Cruzas.', fx: [{ kind: 'xp', n: 1 }] },
          { min: 1, text: 'El dintel cede.', fx: [{ kind: 'dmg', n: 3 }, { kind: 'trap' }] }
        ] })
      ] },
    { id: 'eco_cantor', theme: 'clases', title: 'Nota en el hueso', text: 'Un fémur suena si lo golpeas. La nota conoce a los muertos.', fragment: 'El Cantor le habla al osario y a veces el osario contesta sin morder.', floors: [2, 3, 4],
      choices: [
        ch('Cantar', 'Si el Cantor está, los muertos no se levantan y dejas oro.', [{ kind: 'gold', n: 3 }, { kind: 'xp', n: 2 }], { needClass: 'cantor' }),
        ch('Romper el hueso', 'Silencio, y un guardián.', [{ kind: 'spawn', arch: 'zombie', n: 1 }])
      ] },
    { id: 'eco_huerfano', theme: 'clases', title: 'Aprendiz sin tutor', text: 'Alguien dejó un delantal y una quemadura en la pared. No hay maestro.', classId: 'sin_maestro', fragment: 'El Sin Maestro baja porque nadie le explicó que no debía.', floors: [1, 2, 3, 4],
      choices: [
        ch('Ponerte el delantal', 'Cura y un pergamino.', [{ kind: 'heal', n: 2 }, { kind: 'scroll' }]),
        ch('Dejarlo', 'Experiencia.', [{ kind: 'xp', n: 2 }])
      ] },
    { id: 'eco_madre', theme: 'patrones', title: 'Velo de la Madre', text: 'Hollín fino cae como un pañuelo. Tu patrón, si es ella, lo reconoce.', patron: 'madre_hollin', fragment: 'Madre de Hollín cubre al que aguanta, no al que huye.', floors: [1, 2, 3, 4],
      choices: [
        ch('Dejar que te cubra', 'Un velo y angustia.', [{ kind: 'heal', n: 2 }, { kind: 'iframe' }, { kind: 'torment', n: 1 }]),
        ch('Sacudirte', 'Oro en el hollín.', [{ kind: 'gold', n: 2 }])
      ] },
    { id: 'eco_ojo', theme: 'patrones', title: 'El ojo abre un pozo', text: 'Ves el suelo un segundo antes de que mienta.', patron: 'ojo_fosa', fragment: 'Ojo de la Fosa no mira al frente. Mira al hueco.', floors: [1, 2, 3],
      choices: [
        ch('Mirar', 'Revela trampas.', [{ kind: 'reveal' }]),
        ch('Cerrar el ojo', 'Curas el mareo.', [{ kind: 'heal', n: 2 }])
      ] },
    { id: 'eco_lector', theme: 'patrones', title: 'Lectura que quema', text: 'Una frase se enciende sola si tu patrón es el Lector.', patron: 'lector_brasa', fragment: 'El Lector de Brasa enciende lo que otro ya marcó.', floors: [1, 2, 3, 4],
      choices: [
        ch('Leer en voz alta', 'Daño permanente y una quemadura.', [{ kind: 'dmgstat', n: 1 }, { kind: 'dmg', n: 1 }]),
        ch('Cerrar el libro', 'Experiencia.', [{ kind: 'xp', n: 2 }])
      ] },
    { id: 'eco_nodriza', theme: 'patrones', title: 'Savias en el musgo', text: 'El musgo sangra verde. La Nodriza sabría qué guardar.', patron: 'nodriza_savia', fragment: 'Nodriza de Savia cura al grupo y le cobra al pozo en silencio.', floors: [1, 2, 3],
      choices: [
        ch('Recoger savia', 'Quita males y cura.', [{ kind: 'cleanse' }, { kind: 'heal', n: 3 }]),
        ch('No tocarla', 'Una ración crece sola.', [{ kind: 'food', n: 1 }])
      ] },
    { id: 'eco_guardian', theme: 'patrones', title: 'Poste que obedece', text: 'Un poste de piedra se inclina hacia ti si el Guardián del Dintel te acompaña.', patron: 'guardian_dintel', fragment: 'El Guardián del Dintel no cierra puertas: las convence.', floors: [1, 2, 3],
      choices: [
        ch('Apoyarte', 'Comida y alivio, si hay ladera.', [{ kind: 'food', n: 1 }, { kind: 'relief', n: 1 }]),
        ch('Derribarlo', 'Oro y ruido.', [{ kind: 'gold', n: 2 }, { kind: 'torment', n: 1 }])
      ] },
    { id: 'eco_coro', theme: 'patrones', title: 'Estrofa a dos voces', text: 'El coro suena mejor si no estás solo.', patron: 'coro_ceniza', fragment: 'Coro de Ceniza canta más fuerte cuando hay quien responda.', floors: [1, 2, 3, 4],
      choices: [
        ch('Cantar', 'Si hay compañero, duele menos y da más.', [{ kind: 'xp', n: 2 }, { kind: 'heal', n: 2 }]),
        ch('Callar el coro', 'Oro guardado en la garganta.', [{ kind: 'gold', n: 2 }])
      ] },
    { id: 'eco_voto', theme: 'ladera', title: 'Hoguera que pide quedarse', text: 'El fuego de esta sala no calienta: cuenta cuánto te rindes.', fragment: 'Rendirse ante una hoguera del pozo le enseña a la ladera por dónde vas.', floors: [1, 2, 3, 4],
      choices: [
        ch('Sentarte', 'Curas y el peso sube.', [{ kind: 'heal', n: 4 }, { kind: 'torment', n: 1 }]),
        ch('Dejar una ración y seguir', 'Alivias el peso si lo hay.', [{ kind: 'feed' }, { kind: 'relief', n: 1 }]),
        ch('Apagarla de un taconazo', 'Frío y oro.', [{ kind: 'gold', n: 2 }, { kind: 'dmg', n: 1 }])
      ] },
    { id: 'eco_codicia', theme: 'ladera', title: 'Arca que mira la bolsa', text: 'El arca está entreabierta. Si miras dentro, algo mira tu oro.', fragment: 'La codicia del pozo no quiere tu dinero: quiere que cuentes.', floors: [1, 2, 3],
      choices: [
        ch('Contar el oro', 'Ganas y el peso sube.', [{ kind: 'gold', n: 4 }, { kind: 'torment', n: 1 }]),
        ch('Cerrar sin mirar', 'Experiencia.', [{ kind: 'xp', n: 2 }])
      ] },
    { id: 'eco_caido', theme: 'abismo', title: 'Lo que escribió el Caído', text: '“No subí. Si subiera, las hogueras se apagarían del todo. Que baje otro solo si va a cerrar la boca, no a rescatarme.”', fragment: 'El Caído se quedó para que la ciudad no se quedara a oscuras.', floors: [2, 3, 4],
      choices: [
        ch('Guardar la nota', 'Entra al códice y te da temple.', [{ kind: 'xp', n: 2 }]),
        ch('Quemarla', 'Nadie te pide el nombre. Hoy.', [{ kind: 'relief', n: 1 }])
      ] },
    { id: 'eco_tirada', theme: 'abismo', title: 'Dado en el brocal', text: 'Alguien dejó un dado de hueso en el borde. Pedirte que tires es pedirte que el pozo elija.', fragment: 'Hay tiradas que el pozo escucha.', floors: [1, 2, 3, 4],
      choices: [
        ch('Tirar', 'Alto: alivio. Bajo: peso o sangre.', [], { roll: true, outcomes: [
          { min: 5, text: 'El dado cae a tu favor.', fx: [{ kind: 'relief', n: 1 }, { kind: 'gold', n: 2 }] },
          { min: 3, text: 'Empate con el pozo.', fx: [{ kind: 'xp', n: 1 }] },
          { min: 1, text: 'El pozo se queda el dado y un trozo tuyo.', fx: [{ kind: 'dmg', n: 2 }, { kind: 'torment', n: 1 }] }
        ] }),
        ch('No tocar el dado', 'Sigues.', [{ kind: 'xp', n: 1 }])
      ] },
    { id: 'eco_grupo', theme: 'abismo', title: 'La boca cuenta cabezas', text: 'Si bajáis más de uno, la boca cobra menos a cada cual y recuerda a todos.', fragment: 'El pozo teme menos a un grupo que a un solo nombre.', floors: [1, 2, 3, 4],
      choices: [
        ch('Hablar en coro', 'Mejor si no estás solo.', [{ kind: 'xp', n: 2 }, { kind: 'heal', n: 1 }]),
        ch('Hablar tú solo', 'Te marca.', [{ kind: 'curse' }, { kind: 'gold', n: 2 }])
      ] },
    { id: 'eco_mala', theme: 'abismo', title: 'Mal que se va al subir', text: 'Una maldición de este piso promete soltarse en el siguiente, si la aceptas ahora.', fragment: 'Hay males del pozo que caducan al cambiar de aire.', floors: [1, 2, 3],
      choices: [
        ch('Aceptar el mal', 'Maldición ahora, cura después.', [{ kind: 'curse' }, { kind: 'heal', n: 4 }]),
        ch('Rechazarlo', 'Sangre limpia.', [{ kind: 'dmg', n: 2 }])
      ] },
    { id: 'eco_hoja', theme: 'abismo', title: 'Hoja que aún se lee', text: 'Un pergamino no se ha hecho ceniza. Puedes llevártelo o copiarlo y dejarlo.', fragment: 'Los pergaminos del pozo se gastan al decirse.', floors: [1, 2, 3, 4],
      choices: [
        ch('Llevártelo', 'Un pergamino.', [{ kind: 'scroll' }]),
        ch('Copiar una línea', 'Experiencia, el original se queda.', [{ kind: 'xp', n: 3 }])
      ] },
    { id: 'eco_nudo', theme: 'abismo', title: 'Nudo para el cuello', text: 'Un amuleto cuelga de un clavo. Pesa como un nombre.', fragment: 'Los amuletos de aquí no adornan: atan.', floors: [2, 3, 4],
      choices: [
        ch('Colgártelo', 'Cae un amuleto.', [{ kind: 'item', slot: 'amulet' }]),
        ch('Dejarlo en el clavo', 'Alivio.', [{ kind: 'relief', n: 1 }, { kind: 'xp', n: 1 }])
      ] },
    { id: 'eco_voces_joya', theme: 'ladera', title: 'La joya habla bajito', text: 'Si llevas una joya del puesto maldito, susurra un atajo.', fragment: 'Las joyas malditas no se pierden. Se cobran al refrescarse.', floors: [1, 2, 3, 4],
      choices: [
        ch('Escuchar', 'Oro y peso.', [{ kind: 'gold', n: 3 }, { kind: 'torment', n: 1 }]),
        ch('Taparte el oído', 'Cura pequeña.', [{ kind: 'heal', n: 2 }])
      ] },
    { id: 'eco_ladera', theme: 'ladera', title: 'Frase en la ladera', text: '“Quien suba el peso hasta el final tendrá que mirar a quien se lo puso.”', fragment: 'La ladera no es un lugar: es una cuenta.', floors: [2, 3, 4],
      choices: [
        ch('Aceptar la frase', 'El peso sube y ganas temple.', [{ kind: 'torment', n: 1 }, { kind: 'xp', n: 2 }]),
        ch('Tachar la frase', 'Alivio y un rasguño.', [{ kind: 'relief', n: 1 }, { kind: 'dmg', n: 1 }])
      ] },
    { id: 'eco_cosa', theme: 'ladera', title: 'Rumor de lo que no cabe', text: 'Dicen que en la ladera hay algo que no se mata. Solo se le da la espalda.', fragment: 'Lo Que No Cabe no muere. Cuenta como encuentro igual.', floors: [1, 2, 3, 4],
      choices: [
        ch('Creer el rumor', 'Revelas el miedo y curas.', [{ kind: 'reveal' }, { kind: 'heal', n: 1 }]),
        ch('Ir a buscarlo', 'El peso sube.', [{ kind: 'torment', n: 1 }, { kind: 'xp', n: 1 }])
      ] },
    { id: 'eco_paladar', theme: 'abismo', title: 'Antes del paladar', text: 'Este aire ya sabe a boca. Si llegas al fondo con un pacto, una brasa o un nombre, la boca tendrá qué decir.', floors: [3, 4], fragment: 'El santuario es el paladar. El jefe de allí habla con la boca de otro.',
      choices: [
        ch('Seguir', 'Temple.', [{ kind: 'xp', n: 2 }]),
        ch('Dejar una ofrenda de 2 oros', 'Alivio.', [{ kind: 'offer', n: 2 }, { kind: 'relief', n: 1 }])
      ] }
  ];

  const AURAS = [
    { id: 'bolsa', name: 'Aura de la Bolsa Hueca', tormentor: 'cobrador', passive: 'Cada oro de sala te da uno más.',
      blurb: 'La codicia te llena los bolsillos y le enseña al pozo cuánto cargas.',
      anguish: 'Abrir arcas, puestos o contar oro.', relief: 'Gastar oro en ofrendas.',
      ghostAt: 3, ghostStatus: 'gold',
      steps: [
        'La bolsa pesa, todavía no muerde.',
        'Los precios de los puestos suben.',
        'El Residuo sale a contar tus monedas.',
        'Las hogueras calientan menos.',
        'El Residuo roba oro al golpearte.',
        'Las trampas cobran el doble de polvo.',
        'El Cobrador Sin Rostro quiere el saldo.'
      ] },
    { id: 'pozo', name: 'Aura del Pozo Quieto', tormentor: 'sed', passive: 'La primera vez que caes muy bajo en un piso, recuperas un soplo.',
      blurb: 'La desesperación te sostiene una vez y luego te pide que no te levantes.',
      anguish: 'Sentarte a una hoguera o rendirte en un nicho.', relief: 'Seguir sin descansar y dejar comida.',
      ghostAt: 3, ghostStatus: 'bleed',
      steps: [
        'El ánimo baja un dedo.',
        'Descansar atrae al Residuo.',
        'El Residuo sale y abre heridas.',
        'Cada cura llega más corta.',
        'Las heridas del Residuo no cierran solas.',
        'Lo negativo de las salas se dobla.',
        'La Sed Que No Baja viene a cobrarse el soplo.'
      ] },
    { id: 'sueno', name: 'Aura del Sueño Rajado', tormentor: 'techo', passive: 'Tus pruebas de eco suman uno al mejor dado.',
      blurb: 'Las pesadillas te dejan ver el dado y te quitan el resto de los ojos.',
      anguish: 'Tirar dados en ecos, tumbas o sondeos.', relief: 'Negarte a tirar cuando puedes.',
      ghostAt: 2, ghostStatus: 'blind',
      steps: [
        'Duermes con un ojo abierto.',
        'El Residuo nace de un mal sueño.',
        'El Residuo ciega al tocar.',
        'Las pruebas oyen solo un dado.',
        'Las trampas se esconden mejor.',
        'Ver cuesta vida.',
        'El Que Duerme en el Techo despierta.'
      ] },
    { id: 'tos', name: 'Aura del Aliento Verde', tormentor: 'tos', passive: 'Tus golpes llevan tos: +1 de daño.',
      blurb: 'La pestilencia te afila y te pudre la despensa.',
      anguish: 'Entrar en pelea.', relief: 'Purificar un mal o limpiar el aire.',
      ghostAt: 3, ghostStatus: 'poison',
      steps: [
        'Toses una vez, sin sangre.',
        'La comida se vuelve sospechosa.',
        'El Residuo sale tosiendo.',
        'El Residuo envenena.',
        'Cada pelea nueva sube el peso ella sola.',
        'Las trampas huelen a podredumbre.',
        'La Tos del Pozo quiere tu aliento.'
      ] }
  ];

  const TORMENTORS = [
    { id: 'cobrador', name: 'El Cobrador Sin Rostro', aura: 'bolsa', vice: 'codicia',
      line: '“No quiero tu sangre. Quiero que me digas cuánto te queda.”',
      phase2: 'Se arranca la bolsa de la cara y cada golpe te deja sin monedas.',
      status: 'gold', color: 0xfbbf24, accent: 0x7c2d12, model: 'boss1',
      reward: 'Al vencerlo, el oro deja de pesarte y el códice guarda su nombre.' },
    { id: 'sed', name: 'La Sed Que No Baja', aura: 'pozo', vice: 'desesperación',
      line: '“Te levanté una vez. Ahora quédate en el suelo, que es más honesto.”',
      phase2: 'Se bebe tu herida y la escupe más ancha.',
      status: 'bleed', color: 0x1e3a8a, accent: 0x93c5fd, model: 'boss3',
      reward: 'Al vencerla, el soplo prestado queda saldado.' },
    { id: 'techo', name: 'El Que Duerme en el Techo', aura: 'sueno', vice: 'pesadilla',
      line: '“Soñé tu dado. Salió el lado que no quieres mirar.”',
      phase2: 'Abre todos los ojos y te deja a ciegas un tramo.',
      status: 'blind', color: 0x312e81, accent: 0xc4b5fd, model: 'boss2',
      reward: 'Al vencerlo, las pruebas vuelven a oír todos tus dados.' },
    { id: 'tos', name: 'La Tos del Pozo', aura: 'tos', vice: 'pestilencia',
      line: '“Traje el aliento de los que ya no suben. Tómalo, que a ti te sobra.”',
      phase2: 'Tose una nube. El veneno ya no distingue amigo de suelo.',
      status: 'poison', color: 0x3f6212, accent: 0xbef264, model: 'boss2',
      reward: 'Al vencerla, el aire del piso deja de cobrarte la despensa.' }
  ];

  const DELVING = [
    { id: 'umbral_cobro', title: 'Umbral que cobra', text: '“Todos dejan algo para que la puerta acuerde abrirse.”', fx: [{ kind: 'dmg', n: 2 }] },
    { id: 'mil_hojas', title: 'Pasillo de mil hojas', text: '“Buscas una salida entre hojas que todas dicen ser la buena.”', roll: true, outcomes: [
      { min: 4, text: 'Das con el vano.', fx: [{ kind: 'xp', n: 2 }] },
      { min: 1, text: 'Pierdes el día y el estómago.', fx: [{ kind: 'food', n: -2 }, { kind: 'dmg', n: 1 }] }
    ] },
    { id: 'hogar_apagado', title: 'Hogar apagado', text: '“Quien huyó, huyó deprisa. Dejó calor en las piedras.”', safe: true, fx: [{ kind: 'gold', n: 3 }, { kind: 'heal', n: 2 }] },
    { id: 'gas_agrio', title: 'Aire agrio', text: 'Una vena del muro suelta un vaho que no es humo.', fx: [{ kind: 'dmg', n: 2 }, { kind: 'torment', n: 1 }] },
    { id: 'gas_limpio', title: 'Aire que perdona', text: 'Por un tramo, el pozo olvida cobrarte.', fx: [{ kind: 'cleanse' }, { kind: 'relief', n: 1 }] },
    { id: 'moneda_suelta', title: 'Moneda en la ranura', text: 'Alguien pagó por ti y se arrepintió tarde.', fx: [{ kind: 'gold', n: 2 }] },
    { id: 'estomago', title: 'Hambre del brocal', text: 'El descenso te pide ración o carne.', fx: [{ kind: 'food', n: -1 }] },
    { id: 'puente_fino', title: 'Puente de una tabla', text: 'Cruzar es una prueba pequeña.', roll: true, outcomes: [
      { min: 4, text: 'La tabla aguanta.', fx: [{ kind: 'xp', n: 1 }] },
      { min: 1, text: 'La tabla no aguanta.', fx: [{ kind: 'dmg', n: 3 }] }
    ] },
    { id: 'voz_baja', title: 'Voz en el pozo ciego', text: 'Te ofrece un atajo si aceptas peso.', fx: [{ kind: 'reveal' }, { kind: 'torment', n: 1 }] },
    { id: 'racion_olvidada', title: 'Ración bajo una losa', text: 'Alguien escondió comida de sí mismo.', safe: true, fx: [{ kind: 'food', n: 1 }] },
    { id: 'sello_ajeno', title: 'Sello que no es tuyo', text: 'Pide el oficio correcto o un pago de vida.', roll: true, outcomes: [
      { min: 5, text: 'El sello te confunde con quien debía bajar.', fx: [{ kind: 'gold', n: 2 }, { kind: 'xp', n: 1 }] },
      { min: 1, text: 'Te muerde el oficio que no tienes.', fx: [{ kind: 'dmg', n: 2 }] }
    ] },
    { id: 'nada_util', title: 'Tramo vacío', text: 'Por una vez, el pozo no opina.', fx: [{ kind: 'xp', n: 1 }] }
  ];

  const JEWELS = [
    { id: 'cuenta_rajada', name: 'Cuenta Rajada', refresh: '2 de oro', refreshKind: 'gold', refreshN: 2,
      blurb: 'Miras el suelo antes de pisarlo.', use: 'Revela las trampillas de este piso.' },
    { id: 'sortija_hambre', name: 'Sortija Hambrienta', refresh: '1 ración', refreshKind: 'food', refreshN: 1,
      blurb: 'El siguiente golpe tiene hambre.', use: 'Tu próximo golpe suma 3 de daño.' },
    { id: 'arete_tos', name: 'Arete de Tos', refresh: '2 de vida', refreshKind: 'hp', refreshN: 2,
      blurb: 'El aire de alrededor se pone verde.', use: 'Envenena a los cercanos y te deja una tos breve.' }
  ];

  const PLACES = [
    { id: 'ruinas_hogar', name: 'Ruinas del Hogar Apagado', prop: 'fire', color: 0xf97316, weight: 5, minFloor: 2, mountain: true,
      blurb: '“Quien vivió aquí se fue sin apagar, y aun así no queda brasa.”',
      choices: [ch('Rebuscar', 'Una recompensa modesta.', [{ kind: 'gold', n: 3 }, { kind: 'food', n: 1 }])] },
    { id: 'puente_costillas', name: 'Puente de Costillas', prop: 'planks', color: 0xe7e5e4, weight: 4, minFloor: 2, mountain: true,
      blurb: '“Los huesos hacen de tabla. Crujen con tu nombre.”',
      choices: [ch('Cruzar', 'Tirada.', [], { roll: true, outcomes: [
        { min: 4, text: 'Cruzas.', fx: [{ kind: 'xp', n: 2 }] },
        { min: 1, text: 'Una costilla cede.', fx: [{ kind: 'dmg', n: 3 }, { kind: 'trap' }] }
      ] })] },
    { id: 'cueva_aliento', name: 'Cueva del Aliento', prop: 'crack', color: 0x84cc16, weight: 4, minFloor: 3, mountain: true,
      blurb: '“La cueva exhala. No es viento.”',
      choices: [
        ch('Entrar', 'Pelea.', [{ kind: 'spawn', arch: 'stalker', n: 1 }, { kind: 'torment', n: 1 }]),
        ch('Tapar la boca de la cueva', 'Alivio.', [{ kind: 'relief', n: 1 }, { kind: 'xp', n: 1 }])
      ] },
    { id: 'pueblo_quieto', name: 'Pueblo de los que no Bajaron', prop: 'huts', color: 0xfde68a, weight: 4, minFloor: 3, mountain: true,
      blurb: '“Casas sin techo. Nadie bajó, y nadie queda para decir por qué.”',
      choices: [
        ch('Comprar una ración (3 oro)', 'El puesto no regatea.', [{ kind: 'buyfood', n: 3 }]),
        ch('Irte', 'Nada.', [{ kind: 'xp', n: 1 }])
      ] },
    { id: 'ermita_tos', name: 'Ermita de la Tos', prop: 'basin', color: 0x65a30d, weight: 4, minFloor: 2, mountain: true,
      blurb: '“Un nicho verde. Rendirse aquí es decirle a la ladera que estás cansado.”',
      choices: [
        ch('Arrodillarte', 'Curas y sube el peso.', [{ kind: 'heal', n: 4 }, { kind: 'torment', n: 1 }]),
        ch('Dejar el velo, si lo llevas', 'Te quitas lo pegado.', [{ kind: 'unveil' }])
      ] },
    { id: 'losa_nombre', name: 'Losa del Nombre', prop: 'pedestal', color: 0xe2e8f0, weight: 3, minFloor: 3, mountain: true,
      blurb: '“Aquí el Caído pudo haber escrito y no escribió.”',
      choices: [
        ch('Escribir el tuyo', 'Queda dicho.', [{ kind: 'xp', n: 2 }], { flag: ['nombre', 'dicho'] }),
        ch('Dejar la losa en blanco', 'Queda callado.', [{ kind: 'dmg', n: 1 }], { flag: ['nombre', 'callado'] })
      ] },
    { id: 'paso_cosa', name: 'Paso de lo que no cabe', prop: 'hood', color: 0x44403c, weight: 3, minFloor: 2, mountain: true, horror: true,
      blurb: '“No se mata. Se le da la espalda y se paga el haberlo visto.”',
      choices: [ch('Dar la espalda', 'En los pisos altos es una prueba. Antes, solo duele.', [{ kind: 'horror' }])] },
    { id: 'velo_suelo', name: 'Velo en el suelo', prop: 'crack', color: 0x6366f1, weight: 3, minFloor: 2, mountain: true,
      blurb: '“Algunas trampas no se esquivan: se te pegan.”',
      choices: [ch('Pisar con cuidado', 'Tirada. Fallo: el velo se te queda.', [], { roll: true, outcomes: [
        { min: 4, text: 'Lo esquivas.', fx: [{ kind: 'xp', n: 1 }] },
        { min: 1, text: 'Se te pega a la piel.', fx: [{ kind: 'veil' }, { kind: 'dmg', n: 1 }] }
      ] })] }
  ];

  const STATIC_FRAGMENTS = [
    { id: 'abismo_boca', theme: 'abismo', title: 'La boca cerrada', body: 'El Abismo no es una mina. Es una garganta. Aprende nombres para terminar de tragar la ciudad.' },
    { id: 'abismo_caido', theme: 'abismo', title: 'El Caído', body: 'La primera partida no volvió. Su guía se quedó de gozne para que las hogueras de arriba no murieran del todo.' },
    { id: 'clase_cenizero', theme: 'clases', title: 'El Cenizero', body: 'Aguanta el derrumbe. Su marca de brasa es lo que otros oficios rematan.' },
    { id: 'clase_rastreacriptas', theme: 'clases', title: 'La Rastreacriptas', body: 'Lee huellas y critica al que ya está marcado. Sin tanque, lee un suelo vacío.' },
    { id: 'clase_tejedor', theme: 'clases', title: 'El Tejedor de Códices', body: 'Cose frases y remata la marca ajena. Solo, sus márgenes no tienen a quién cubrir.' },
    { id: 'clase_boticaria', theme: 'clases', title: 'La Boticaria Errante', body: 'Filtra el vapor. En grupo, su frasco también alcanza al compañero.' },
    { id: 'clase_piel', theme: 'clases', title: 'La Pielcambiante', body: 'En paz es musgo y apoyo. En pelea es hollín, zarpas y más coraza. Vuelve sola cuando el combate acaba.' },
    { id: 'clase_vigia', theme: 'clases', title: 'El Vigía de Hollín', body: 'Lee el polvo y deja las trampillas a la vista.' },
    { id: 'clase_centinela', theme: 'clases', title: 'La Centinela del Dintel', body: 'Anula la primera caída del piso y aguanta el marco.' },
    { id: 'clase_cantor', theme: 'clases', title: 'El Cantor del Osario', body: 'Las tumbas le suman uno. Los muertos, a veces, se quedan quietos.' },
    { id: 'clase_sin_maestro', theme: 'clases', title: 'El Sin Maestro', body: 'Aprendiz sin tutor. Los sellos ajenos le cuestan un punto de vida. El peso de la ladera no le cobra por su habilidad.' },
    { id: 'pat_madre_hollin', theme: 'patrones', title: 'Madre de Hollín', body: 'Cubre al que aguanta el golpe. Su velo niega un golpe, una vez por piso.' },
    { id: 'pat_ojo_fosa', theme: 'patrones', title: 'Ojo de la Fosa', body: 'Premia a quien lee el suelo. Abre el ojo y las trampillas quedan dichas.' },
    { id: 'pat_lector_brasa', theme: 'patrones', title: 'Lector de Brasa', body: 'Enciende lo que otro ya marcó.' },
    { id: 'pat_nodriza_savia', theme: 'patrones', title: 'Nodriza de Savia', body: 'Cuida al grupo al entrar en cada piso y purga los males.' },
    { id: 'pat_guardian_dintel', theme: 'patrones', title: 'Guardián del Dintel', body: 'El umbral obedece. Congela al más cercano, una vez por piso.' },
    { id: 'pat_coro_ceniza', theme: 'patrones', title: 'Coro de Ceniza', body: 'Canta más fuerte si no vas solo.' },
    { id: 'jefe_alcaide', theme: 'jefes', title: 'El Alcaide de Hollín', body: 'Golpea el suelo para que mires abajo, no a la salida.' },
    { id: 'jefe_madre_telas', theme: 'jefes', title: 'La Madre de Telas', body: 'Teje hijos de polvo y los manda con tu olor.' },
    { id: 'jefe_coloso_partes', theme: 'jefes', title: 'El Coloso en Pedazos', body: 'Cada parte que le rompes lo vuelve más torpe y más honesto.' },
    { id: 'jefe_voz_fosa', theme: 'jefes', title: 'La Voz de la Fosa', body: 'No grita. Te deja una maldición y espera a que la repitas.' },
    { id: 'jefe_horno', theme: 'jefes', title: 'El Horno Andante', body: 'Niega el suelo. Donde pisa no se descansa.' },
    { id: 'jefe_enjambre_rey', theme: 'jefes', title: 'El Rey del Enjambre', body: 'No es uno. Es el número.' },
    { id: 'jefe_duelo_sombra', theme: 'jefes', title: 'El Duelo de Sombra', body: 'Pelea a tu distancia, como si ya conociera tu alcance.' },
    { id: 'jefe_tumba_abierta', theme: 'jefes', title: 'La Tumba que Camina', body: 'Carga y no pide permiso al pasillo.' },
    { id: 'jefe_restos', theme: 'jefes', title: 'Los Restos del Caído', body: 'No tiene fases. Tiene un rezo de cuatro golpes: tos, trago, flanco y embestida. Luego vuelve a empezar.' },
    { id: 'tor_cobrador', theme: 'atormentadores', title: 'El Cobrador Sin Rostro', body: 'La codicia hecha boca. Cuenta tu oro y, cuando el peso se llena, viene a saldar.' },
    { id: 'tor_sed', theme: 'atormentadores', title: 'La Sed Que No Baja', body: 'La desesperación que te levantó una vez y ahora quiere que te quedes abajo.' },
    { id: 'tor_techo', theme: 'atormentadores', title: 'El Que Duerme en el Techo', body: 'La pesadilla que ya tiró tu dado y espera a que mires el resultado.' },
    { id: 'tor_tos', theme: 'atormentadores', title: 'La Tos del Pozo', body: 'La pestilencia del aliento de los que no subieron.' },
    { id: 'lad_residuo', theme: 'ladera', title: 'El Residuo', body: 'No es el atormentador. Es el peso que camina delante de él y se fortalece con cada paso del medidor.' },
    { id: 'lad_cosa', theme: 'ladera', title: 'Lo Que No Cabe', body: 'No se vence. En los tres primeros pisos solo se huye. En el cuarto, una prueba decide si te roza.' },
    { id: 'lad_velo', theme: 'ladera', title: 'El Velo Pegado', body: 'Una trampa que se lleva puesta. Usar el oficio lo alimenta. Se suelta en una ermita o una hoguera, si te acuerdas.' }
  ];

  function fragmentList() {
    const list = STATIC_FRAGMENTS.slice();
    Object.keys(CHAPTERS).forEach((n) => {
      const c = CHAPTERS[n];
      list.push({ id: 'cap_' + n, theme: 'abismo', title: 'Piso ' + n + ': ' + c.title, body: c.enter });
    });
    EVENTS.forEach((e) => {
      list.push({ id: e.id, theme: e.theme || 'abismo', title: e.title, body: e.fragment || e.text });
    });
    return list;
  }

  const THEME_LABELS = {
    abismo: 'El Abismo',
    clases: 'Clases',
    patrones: 'Patrones',
    jefes: 'Jefes',
    atormentadores: 'Atormentadores',
    mascotas: 'Mascotas',
    ladera: 'La Ladera'
  };

  function auraById(id) { return AURAS.find((a) => a.id === id) || null; }
  function tormentorById(id) { return TORMENTORS.find((t) => t.id === id) || null; }
  function jewelById(id) { return JEWELS.find((j) => j.id === id) || null; }
  function placeById(id) { return PLACES.find((p) => p.id === id) || null; }

  function placesAsRooms() {
    return PLACES.map((p) => Object.assign({}, p));
  }

  function eventFits(ev, ctx) {
    if (ev.floors && ev.floors.indexOf(ctx.floor) === -1) return false;
    if (ev.classId && ctx.heroClass !== ev.classId) return false;
    if (ev.patron && ctx.patron !== ev.patron) return false;
    if (ev.need) {
      const keys = Object.keys(ev.need);
      for (let i = 0; i < keys.length; i++) if (ctx.tale[keys[i]] !== ev.need[keys[i]]) return false;
    }
    if (ctx.seen && ctx.seen[ev.id]) return false;
    return true;
  }

  function pickEvent(ctx) {
    const pool = EVENTS.filter((e) => eventFits(e, ctx));
    if (!pool.length) return null;
    const i = Math.floor((ctx.roll || Math.random()) * pool.length);
    return pool[i];
  }

  function pickDelving(opts) {
    let deck = DELVING.slice();
    if (opts && opts.hard) deck = deck.filter((c) => !c.safe);
    if (!deck.length) deck = DELVING.slice();
    const a = deck[Math.floor(Math.random() * deck.length)];
    let b = deck[Math.floor(Math.random() * deck.length)];
    if (deck.length > 1) {
      while (b.id === a.id) b = deck[Math.floor(Math.random() * deck.length)];
    }
    if (opts && opts.blind) return [a];
    return [a, b];
  }

  function endingFor(tale) {
    tale = tale || {};
    if (tale.pacto === 'abierto') {
      return { id: 'gozne', title: 'Te quedas de gozne', text: 'La boca acepta el cambio de diente. La ciudad enciende un fuego triste y tú no subes. Alguien, más adelante, bajará a preguntar por ti.' };
    }
    if (tale.brasa === 'ahogada' && tale.pacto !== 'abierto') {
      return { id: 'frios', title: 'Hogares fríos', text: 'Cierras la garganta ahogando la brasa. Subes. Arriba las hogueras no vuelven. La ciudad vive, y tiene frío.' };
    }
    if (tale.nombre === 'dicho' && tale.pacto === 'sellado') {
      return { id: 'devuelto', title: 'El nombre devuelto', text: 'Dijiste el nombre y sellaste el pacto. La boca se cierra sobre su propia sílaba. Sales con ceniza en la lengua y la ciudad conserva un fuego pequeño.' };
    }
    return { id: 'rota', title: 'La garganta rota', text: 'Rompes el paladar sin trato. El pozo cae detrás de ti. No sabes si la boca murió o solo cambió de calle.' };
  }

  function bossSpeech(boss, tale) {
    tale = tale || {};
    const name = boss && boss.name ? boss.name : 'la boca';
    if (boss && boss.id === 'restos_caido') {
      if (tale.pacto === 'abierto') return 'Los Restos del Caído te reconocen: “Entonces quédate. Yo ya cumplí.”';
      if (tale.nombre === 'dicho') return 'Los Restos del Caído dicen tu nombre mejor que tú. “Ya lo aprendió. Ahora ciérrale la boca.”';
      if (tale.brasa === 'ahogada') return 'Los Restos del Caído tosen ceniza fría. “Apagaste lo único que les quedaba arriba.”';
      return 'Los Restos del Caído no piden rescate. “No subas con lo que yo guardé. Ciérralo.”';
    }
    if (tale.pacto === 'abierto') return name + ' habla con la boca de otro: “El trato está hecho. Falta que no te arrepientas.”';
    if (tale.nombre === 'dicho') return name + ' pronuncia tu nombre antes de golpear. Ya no eres un extraño.';
    if (tale.brasa === 'ahogada') return name + ' está frío. “Sin brasa no hay ciudad. Solo pozo.”';
    return name + ' es un diente de la boca. No es el final: es el paladar.';
  }

  function loadCodex(key) {
    try {
      const raw = localStorage.getItem(key);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
      return [];
    }
  }

  function saveCodex(key, ids) {
    try { localStorage.setItem(key, JSON.stringify(ids)); } catch (err) { /* sin almacén */ }
  }

  window.Abismo.Lore = {
    CHAPTERS: CHAPTERS,
    EVENTS: EVENTS,
    AURAS: AURAS,
    TORMENTORS: TORMENTORS,
    DELVING: DELVING,
    JEWELS: JEWELS,
    PLACES: PLACES,
    THEME_LABELS: THEME_LABELS,
    fragmentList: fragmentList,
    auraById: auraById,
    tormentorById: tormentorById,
    jewelById: jewelById,
    placeById: placeById,
    placesAsRooms: placesAsRooms,
    pickEvent: pickEvent,
    pickDelving: pickDelving,
    endingFor: endingFor,
    bossSpeech: bossSpeech,
    loadCodex: loadCodex,
    saveCodex: saveCodex
  };
})();
