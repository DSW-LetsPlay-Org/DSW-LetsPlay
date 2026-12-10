# Estándar de codificación — Let's Play

> **Proyecto:** Let's Play (Red social web para gamers)
> **Etapa:** Estándar técnico
> **Última actualización:** 2026-12-09
> **Versión:** 1.2
> **Stack:** React 19.3.1 + Vite 8.3.6 (frontend) · Express 5.3.0 (backend, CommonJS) · PostgreSQL 16 + Prisma 6.19.3 (persistencia) · WebSocket (`ws`) · imágenes locales (`apps/backend/uploads/`)
> **Documentos relacionados:** [1.1.2 Planificación del trabajo](1.1.2.Planificacion.md), [1.3.1 Diseño conceptual y arquitectura](1.3.1.Arquitectura.md), [1.5.1 Plan de pruebas](1.5.1.Pruebas.md), [1.6.1 Manual de instalación y ejecución](1.6.1.ManualInstalacionYEjecucion.md)

---

## Índice

1. Introducción
   - 1.1. Lenguaje de desarrollo
   - 1.2. Idioma del código fuente
   - 1.3. Alcance del estándar
2. Reglas de nombrado
   - 2.1. Variables
   - 2.2. Campos y propiedades de objetos/clases
   - 2.3. Constantes
   - 2.4. Parámetros
   - 2.5. Funciones y métodos
   - 2.6. Clases
   - 2.7. Componentes de React
   - 2.8. Hooks personalizados
   - 2.9. Interfaces y tipos (si se usa TypeScript)
   - 2.10. Archivos y carpetas
   - 2.11. Abreviaturas válidas
3. Estilos de código
   - 3.1. Indentación
   - 3.2. Longitud máxima de línea
   - 3.3. Uso de espacios en blanco
   - 3.4. Llaves
   - 3.5. Paréntesis
   - 3.6. Comillas y punto y coma
4. Prácticas de programación
   - 4.1. Principios generales
   - 4.2. Funciones flecha (arrow functions)
   - 4.3. Uso de const/let
   - 4.4. Async/await y promesas
   - 4.5. Desestructuración y spread
   - 4.6. Métodos funcionales de arreglos (map, filter, reduce)
5. Estructuras de control
   - 5.1. If - else
   - 5.2. If de una línea
   - 5.3. Else if
   - 5.4. Switch
   - 5.5. Operadores ternarios
   - 5.6. While
   - 5.7. Do-while
   - 5.8. For / for-of / for-in
6. Manejo de excepciones
   - 6.1. Bloques try-catch
   - 6.2. Manejo de errores en código asíncrono
   - 6.3. Middleware de manejo de errores en Express
   - 6.4. Registro de errores
7. Comentarios
   - 7.1. Comentarios de línea única
   - 7.2. Comentarios de bloque
   - 7.3. Comentarios JSDoc (documentación de API)
8. Pruebas
   - 8.1. Casos a cubrir
   - 8.2. Nombrado de pruebas
9. Control de versiones
   - 9.1. Sistema de control de versiones
   - 9.2. Repositorio
   - 9.3. Estructura de ramas
   - 9.4. Commits
   - 9.5. Pull Requests
   - 9.6. Resolución de conflictos
10. Bibliografía

---

## 1. Introducción

Este estándar está dirigido al desarrollo del proyecto *Let's Play*, construido con **React 19 + Vite 8** en el frontend, **Express 5** (CommonJS) y WebSocket (`ws`) en el backend, **PostgreSQL 16 + Prisma 6** para la persistencia relacional y almacenamiento local de imágenes (`apps/backend/uploads/`). Se aplica durante todo el desarrollo del producto con el objetivo de establecer una base común para la construcción y lectura del código entre todos los integrantes del equipo y para validar el código generado con apoyo de agentes de IA.

Las reglas de estilo, nombrado y prácticas de este documento siguen las convenciones habituales del ecosistema JavaScript/TypeScript, React y Node.js.

### 1.1. Lenguaje de desarrollo

Este estándar se aplica a **JavaScript (ES2020+)**, usado tanto en el frontend con **React** (ES Modules con Vite) como en el backend con **Express 5** sobre **Node.js** (CommonJS). Si el equipo adopta **TypeScript** en algún módulo del proyecto, las reglas de este documento siguen aplicando; la sección 2.9 cubre las convenciones adicionales para tipos e interfaces.

### 1.2. Idioma del código fuente

El código fuente (nombres de variables, funciones, clases, componentes, comentarios y mensajes de commit) debe escribirse en **inglés**. Se tomó esta decisión para mantener consistencia con el ecosistema de librerías de JavaScript (documentado mayoritariamente en inglés) y para facilitar la integración de nuevas herramientas o colaboradores.

El idioma de la interfaz gráfica (GUI) que ve el usuario final es independiente del código fuente; el proyecto incluye archivos de internacionalización (`es` y `en`) para la UI sin afectar el idioma del código.

### 1.3. Alcance del estándar

El estándar abarca buenas prácticas de programación para React y Express (convenciones recomendadas por la comunidad y por guías ampliamente adoptadas como la Guía de Estilo de Airbnb), legibilidad, orden, espaciado, nombramiento, manejo de excepciones, registro de errores, pruebas y control de versiones. También sirve como referencia para revisar y validar el código antes de integrarlo a `main`.

---

## 2. Reglas de nombrado

Estas reglas establecen las convenciones que el equipo debe seguir para nombrar los elementos del código. El objetivo es mantener un código **uniforme, claro y fácil de comprender y mantener**.

En el ecosistema web **camelCase** es la convención dominante para variables, funciones, parámetros y campos, mientras que **PascalCase** se reserva para clases y componentes de React. Es obligatorio utilizar nombres **significativos** y **descriptivos** (Airbnb, 2026).

### 2.1. Variables

Las variables deben utilizar nombres acordes con el dominio, claros y descriptivos, usando **camelCase**. Se deben evitar los nombres abreviados o de una sola letra, salvo en contadores de ciclos (sección 5.8) o en parámetros de callbacks muy cortos (sección 4.2.1).

**Correcto**

```javascript
let playerHealth = 100;
let movementSpeed = 5.5;
```

**Incorrecto**

```javascript
let ph = 100;
let MovementSpeed = 5.5;
```

### 2.2. Campos y propiedades de objetos/clases

Los campos de clases y las propiedades de objetos deben escribirse en **camelCase**, sin importar si son públicos o privados (los campos privados se marcan con el prefijo `#`, propio del lenguaje).

**Correcto**

```javascript
class GameSession {
    #currentWeapon;
    activePlayers = [];

    constructor() {
        this.#currentWeapon = null;
    }
}
```

**Incorrecto**

```javascript
class GameSession {
    CurrentWeapon;
    Active_Players = [];
}
```

### 2.3. Constantes

Los valores que representan una constante verdadera de configuración o de dominio (que no cambian en tiempo de ejecución y son conocidos de antemano) deben usar **UPPER_SNAKE_CASE**. Las variables declaradas con `const` que únicamente evitan la reasignación de una referencia local siguen la regla de variables (`camelCase`); `const` no implica automáticamente `UPPER_SNAKE_CASE`.

**Correcto**

```javascript
const MAX_LOGIN_ATTEMPTS = 3;
const DEFAULT_AVATAR_URL = "/assets/default-avatar.png";

// Local immutable reference follows camelCase
const totalPlayers = activePlayers.length;
```

**Incorrecto**

```javascript
const maxloginattempts = 3;
const Default_Avatar_Url = "/assets/default-avatar.png";
```

#### 2.3.1. Razonamiento

Reservar `UPPER_SNAKE_CASE` para constantes de configuración o dominio permite distinguir a primera vista un valor fijo del sistema de una variable local declarada con `const` por buena práctica.

### 2.4. Parámetros

Los parámetros de funciones y métodos deben utilizar **camelCase** y tener nombres que describan claramente el dato que reciben. No se deben usar nombres ambiguos ni abreviaturas innecesarias.

**Correcto**

```javascript
function dealDamage(dealtDamage, currentHp) {
}
```

**Incorrecto**

```javascript
function dealDamage(Dmg, h) {
}
```

### 2.5. Funciones y métodos

Las funciones y métodos deben tener nombres claros, descriptivos y representar la acción que realizan, usando **camelCase**. Esto aplica tanto a funciones declaradas (`function`) como a funciones flecha asignadas a una constante y a métodos de clases.

**Correcto**

```javascript
function startGame() {
}

const calculatePlayerDamage = (attacker, defender) => {
};
```

**Incorrecto**

```javascript
function StartGame() {
}

const calc_dmg = (attacker, defender) => {
};
```

#### 2.5.1. Razonamiento

`StartGame` es incorrecto porque usa `PascalCase`, reservado en JavaScript para clases y componentes de React; `calc_dmg` es incorrecto porque usa `snake_case` y una abreviatura poco descriptiva.

### 2.6. Clases

Las clases deben nombrarse con un sustantivo descriptivo y escribirse en **PascalCase**.

**Correcto**

```javascript
class UserRepository {
}
```

**Incorrecto**

```javascript
class userRepository {
}
```

### 2.7. Componentes de React

Los componentes de React deben nombrarse en **PascalCase**, sean funciones o clases, ya que React distingue componentes de elementos HTML nativos por la mayúscula inicial. El nombre del archivo del componente debe coincidir con el nombre del componente (sección 2.10).

**Correcto**

```jsx
function UserProfileCard({ user }) {
    return <div className="profile-card">{user.name}</div>;
}

export default UserProfileCard;
```

**Incorrecto**

```jsx
function userProfileCard({ user }) {
    return <div className="profile-card">{user.name}</div>;
}
```

#### 2.7.1. Razonamiento

Si `userProfileCard` se escribe en minúscula, React lo interpreta como una etiqueta HTML nativa (`<userprofilecard />`) y no como un componente, lo cual rompe la aplicación.

### 2.8. Hooks personalizados

Los hooks personalizados de React deben iniciar obligatoriamente con el prefijo `use`, seguido del nombre en **camelCase**, siguiendo la convención que React utiliza para identificar hooks y aplicar las *Rules of Hooks* (React, 2026).

**Correcto**

```javascript
function useFriendsList(userId) {
    // ...
}
```

**Incorrecto**

```javascript
function friendsList(userId) {
    // ...
}

function GetFriendsList(userId) {
    // ...
}
```

### 2.9. Interfaces y tipos (si se usa TypeScript)

En TypeScript **no se usa prefijo** para interfaces ni tipos; se nombran en **PascalCase** con un sustantivo descriptivo del contrato o forma de datos que representan.

**Correcto**

```typescript
interface UserProfile {
    id: string;
    displayName: string;
}

type GameInvite = {
    fromUserId: string;
    toUserId: string;
};
```

**Incorrecto**

```typescript
interface IUserProfile {
    id: string;
    displayName: string;
}
```

#### 2.9.1. Razonamiento

En TypeScript un prefijo como `I` se considera ruido innecesario, porque el propio sistema de tipos ya distingue interfaces de clases (TypeScript, 2026).

### 2.10. Archivos y carpetas

- Los archivos que exportan **un componente de React** deben nombrarse igual que el componente, en `PascalCase`: `UserProfileCard.jsx`.
- Los archivos que exportan **hooks** deben iniciar con `use`, en `camelCase`: `useFriendsList.js`.
- Los demás archivos (utilidades, servicios, repositorios, routers, middlewares) deben nombrarse en **camelCase** y describir claramente su contenido: `authService.js`, `postRepository.js`, `postsRouter.js`.
- Las carpetas se nombran en **camelCase** o en minúsculas separadas por guiones (`kebab-case`), de forma consistente dentro de todo el proyecto.
- Las carpetas que agrupan un componente de React con sus archivos auxiliares (CSS, subcomponentes) se nombran en **PascalCase**, igual que el componente: `components/ReportModal/`.

**Correcto**

```text
components/UserProfileCard.jsx
hooks/useFriendsList.js
services/authService.js
routes/postsRouter.js
repositories/postRepository.js
```

**Incorrecto**

```text
components/userprofilecard.jsx
hooks/FriendsList.js
services/AuthService.js
routes/post_router.js
```

### 2.11. Abreviaturas válidas

Las abreviaturas son válidas únicamente en dos casos: que correspondan a términos consolidados del dominio del proyecto (por ejemplo, `LFG` para *Looking for Group*) o que figuren en el siguiente diccionario.

| Abreviatura | Significado |
| :--- | :--- |
| `DTO` | Data Transfer Object |
| `DB` | Database |
| `API` | Application Programming Interface |
| `UI` | User Interface |
| `UX` | User Experience |
| `Req` | Request |
| `Res` | Response |
| `Auth` | Authentication / Authorization |
| `Max` | Maximum |
| `Min` | Minimum |
| `LFG` | Looking for Group |

---

## 3. Estilos de código

### 3.1. Indentación

Para la indentación se utilizan espacios en blanco: cada nivel equivale a **4 espacios** (convención acordada para el proyecto). Un tabulador debe configurarse en el editor para insertar 4 espacios.

**Correcto**

```javascript
class Person {
    printName(repetitions) {
        for (let i = 0; i < repetitions; i++) {
            console.info(this.name);
        }
    }
}
```

**Incorrecto**

```javascript
class Person {
        printName(repetitions) {
                for (let i = 0; i < repetitions; i++) {
                        console.info(this.name);
                }
        }
}
```

### 3.2. Longitud máxima de línea

Cada línea debe tener como máximo **100 caracteres**. Si una expresión supera ese límite, debe dividirse en varias líneas en alguno de los siguientes puntos:

- Operadores lógicos o matemáticos (`&&`, `||`, `+`, `-`, etc.).
- Después de una coma, especialmente en listas de argumentos.
- Después de un paréntesis o corchete de apertura.
- Entre métodos encadenados (*method chaining*), colocando cada `.` en una nueva línea.

**Correcto**

```javascript
const activePlayers = registeredPlayers
    .filter((player) => player.isOnline && !player.isSuspended)
    .map((player) => player.displayName);
```

**Incorrecto**

```javascript
const activePlayers = registeredPlayers.filter((player) => player.isOnline && !player.isSuspended).map((player) => player.displayName);
```

### 3.3. Uso de espacios en blanco

Se utiliza un espacio en blanco alrededor de operadores y después de comas, así como después de las palabras clave de control (`if`, `for`, `while`, `switch`).

**Correcto**

```javascript
const MAX_ITERATIONS = 10;
const total = firstNumber + secondNumber;
console.info("Calculation result:", total);

for (let i = 0; i < MAX_ITERATIONS; i++) {
    console.info("Iteration:", i);
}
```

**Incorrecto**

```javascript
const total=firstNumber+secondNumber;
console.info("Result:"+total);
for(let i=0;i<10;i++){
    console.info(i);
}
```

### 3.4. Llaves

Las llaves de apertura de clases, funciones, componentes y estructuras de control deben ir **en la misma línea** de la declaración, no en una línea nueva. La llave de cierre debe ir en su propia línea, alineada con el inicio de la declaración.

**Correcto**

```javascript
class Client {
    greet() {
        console.info("Hello!");
    }
}
```

**Incorrecto**

```javascript
class Client
{
    greet()
    {
        console.info("Hello!");
    }
}
```

#### 3.4.1. Razonamiento

Este estilo (conocido como *one true brace style* o estilo K&R) es el estándar adoptado por las guías de JavaScript más extendidas (Airbnb, Google y la configuración recomendada de ESLint) y evita errores de inserción automática de punto y coma (Airbnb, 2026).

### 3.5. Paréntesis

Cuando el contenido dentro de los paréntesis de una llamada a función supere la longitud máxima de línea (100 caracteres), debe dividirse en varias líneas con un argumento por línea y el paréntesis de cierre alineado con el inicio de la declaración.

**Correcto**

```javascript
const summary = formatMatchSummary(
    completedTournamentMatchRecord,
    participatingPlayerStatistics,
    regionalLeaderboardConfiguration
);
```

**Incorrecto**

```javascript
const summary = formatMatchSummary(completedTournamentMatchRecord, participatingPlayerStatistics, regionalLeaderboardConfiguration);
```

### 3.6. Comillas y punto y coma

- Se utilizan **comillas dobles (`"`)** para cadenas de texto en JavaScript y para atributos de JSX.
- Se debe **terminar cada sentencia con punto y coma (`;`)** de forma explícita para evitar ambigüedades por inserción automática de punto y coma (ASI).

**Correcto**

```javascript
const greeting = "Welcome back!";
```

**Incorrecto**

```javascript
const greeting = 'Welcome back!'
```

---

## 4. Prácticas de programación

El uso de las siguientes prácticas es muy recomendable y necesario; se sugiere realizar revisiones de código constantes (manuales y con ESLint) para verificar su cumplimiento.

### 4.1. Principios generales

- **Principio de responsabilidad única (SRP):** Cada módulo, componente o función debe tener una única razón de cambio.
- **Evitar código duplicado (DRY):** Extraer lógica repetida a funciones, utilidades o hooks reutilizables.
- **Funciones pequeñas y específicas:** Aproximadamente 30 líneas como máximo; deben hacer únicamente lo que indica su nombre.
- **Número máximo de parámetros:** Una función no debe recibir más de 3 parámetros; si se requieren más, se debe agrupar la entrada en un único objeto de opciones.
- **Complejidad ciclomática:** La complejidad ciclomática de una función no debe superar 10.
- **Sin números mágicos:** Todo valor numérico de negocio o configuración debe extraerse a constantes nombradas en `UPPER_SNAKE_CASE` (sección 2.3).
- **Sin código muerto:** El código que no se utiliza debe eliminarse; está prohibido dejarlo comentado en el repositorio.
- **Valores nulos o indefinidos:** Evitar retornar o propagar `null`/`undefined` sin control; preferir validaciones explícitas o valores predeterminados.
- **Inmutabilidad por defecto:** Usar `const` siempre que no exista reasignación (sección 4.3).
- **Uso de `async`/`await`:** Emplearlo en toda operación asíncrona (peticiones HTTP, consultas a PostgreSQL con Prisma, lectura de archivos).
- **Uso de funciones flecha:** Recomendado para callbacks cortos y cuando se requiere preservar el `this` léxico.
- **Métodos funcionales de arreglos:** Preferir `map`, `filter` y `reduce` sobre bucles manuales cuando mejoren la legibilidad (sección 4.6).
- **Validación de entradas:** Toda entrada proveniente del cliente (`body`, `params`, `query`) debe validarse explícitamente antes de procesarse (tipo, formato y longitud).

### 4.2. Funciones flecha (arrow functions)

Son una forma concisa de escribir funciones que, además, no reenlaza el valor de `this`.

**Sintaxis básica**

```javascript
(parameters) => expressionOrBlock;
```

**Ejemplos**

Con un solo parámetro:

```javascript
const EVEN_DIVISOR = 2;
const isEven = (number) => number % EVEN_DIVISOR === 0;
```

Con múltiples parámetros:

```javascript
const addNumbers = (firstNumber, secondNumber) => firstNumber + secondNumber;
```

Sin parámetros:

```javascript
const greet = () => console.info("Hello!");
```

Con cuerpo de bloque (varias líneas):

```javascript
const classifyNumber = (value) => {
    if (value < 0) {
        return "Negative";
    }
    if (value === 0) {
        return "Zero";
    }
    return "Positive";
};
```

#### 4.2.1. Nota de nombrado de parámetros

En funciones flecha muy cortas usadas como callbacks de un solo paso (por ejemplo, dentro de `map` o `filter`) se permite usar un nombre de una sola letra únicamente cuando el tipo del elemento es evidente por el contexto (como `p` para un elemento de `players`). En funciones nombradas reutilizables se deben usar nombres descriptivos completos.

#### 4.2.2. Cuándo se deben usar

1. Callbacks de métodos funcionales de arreglos (`map`, `filter`, `reduce`), donde se expresa una condición o transformación de forma concisa:

   ```javascript
   const onlinePlayers = players.filter((player) => player.isOnline);
   ```

2. Callbacks o manejadores de eventos cortos en componentes de React:

   ```jsx
   <button onClick={() => setIsOpen(true)}>Open</button>
   ```

3. Cuando se necesita preservar el `this` léxico (por ejemplo, dentro de un método de clase pasado como callback).

#### 4.2.3. Cuándo no se deben usar

1. Cuando la lógica es compleja o extensa. Si supera aproximadamente 10 líneas o requiere varias condiciones, debe extraerse a una función nombrada para mejorar la legibilidad y facilitar las pruebas:

   **Correcto**

   ```javascript
   const POINTS_PER_WIN = 3;
   const CAPTAIN_BONUS = 10;
   const NO_BONUS = 0;
   const MIN_ELIGIBLE_SCORE = 50;
   const MIN_YEARS_ACTIVE = 2;

   const eligiblePlayers = players.filter(isEligiblePlayer);

   function isEligiblePlayer(player) {
       const score = player.wins * POINTS_PER_WIN + player.draws;
       const bonus = player.isCaptain ? CAPTAIN_BONUS : NO_BONUS;
       const adjustedScore = score + bonus - player.penalties;
       return adjustedScore > MIN_ELIGIBLE_SCORE
           && player.yearsActive > MIN_YEARS_ACTIVE
           && !player.isSuspended;
   }
   ```

   **Incorrecto**

   ```javascript
   const eligiblePlayers = players.filter((player) => {
       const score = player.wins * 3 + player.draws;
       const bonus = player.isCaptain ? 10 : 0;
       const adjusted = score + bonus - player.penalties;
       return adjusted > 50 && player.yearsActive > 2 && !player.isSuspended;
   });
   ```

2. Como método en un objeto literal o clase donde se necesite que `this` apunte al objeto en tiempo de llamada en lugar del contexto léxico (en esos casos debe usarse un método o función tradicional).

### 4.3. Uso de const/let

Se debe usar `const` por defecto para toda declaración; solo se usará `let` cuando la variable deba reasignarse explícitamente. **El uso de `var` está prohibido** en el proyecto, ya que su alcance de función (en lugar de bloque) es una fuente común de errores.

**Correcto**

```javascript
const MAX_RETRIES = 3;
let currentAttempt = 0;
```

**Incorrecto**

```javascript
var maxRetries = 3;
var currentAttempt = 0;
```

### 4.4. Async/await y promesas

Toda operación asíncrona (peticiones HTTP, consultas a PostgreSQL con Prisma, lectura de archivos) debe manejarse con `async`/`await` en lugar de encadenar `.then()/.catch()`, ya que mejora la legibilidad y facilita el manejo de errores con `try/catch` (sección 6).

**Correcto**

```javascript
async function getUserProfile(userId) {
    const user = await userRepository.findById(userId);
    return user;
}
```

**Incorrecto**

```javascript
function getUserProfile(userId) {
    return userRepository.findById(userId).then((user) => {
        return user;
    });
}
```

### 4.5. Desestructuración y spread

Se debe usar desestructuración para extraer propiedades de objetos y elementos de arreglos, y el operador *spread* (`...`) para copiar o combinar objetos/arreglos sin mutarlos, en lugar de acceder a propiedades individualmente o mutar estructuras existentes.

**Correcto**

```javascript
const { id, displayName } = user;
const updatedUser = { ...user, displayName: "NewName" };
```

**Incorrecto**

```javascript
const id = user.id;
const displayName = user.displayName;

user.displayName = "NewName";
```

### 4.6. Métodos funcionales de arreglos (map, filter, reduce)

Permiten filtrar, transformar y agregar colecciones de forma declarativa. Deben preferirse sobre bucles manuales (`for`) cuando mejoren la legibilidad y no estén en una ruta crítica de rendimiento.

**Correcto**

```javascript
const MIN_TOP_SCORE = 100;

const topScores = players
    .filter((player) => player.score > MIN_TOP_SCORE)
    .sort((firstPlayer, secondPlayer) => secondPlayer.score - firstPlayer.score)
    .map((player) => player.name);
```

**Incorrecto (bucle manual innecesario)**

```javascript
const topScores = [];
for (let i = 0; i < players.length; i++) {
    if (players[i].score > 100) {
        topScores.push(players[i]);
    }
}
topScores.sort((a, b) => b.score - a.score);
```

#### 4.6.1. Cuándo no se deben usar

En rutas de código muy sensibles al rendimiento (por ejemplo, procesamiento intensivo de grandes colecciones), donde la creación de arreglos intermedios por cada método encadenado puede introducir sobrecarga innecesaria; en esos casos se permite un bucle `for` manual, siempre acompañado de un comentario que explique la razón (sección 7).

---

## 5. Estructuras de control

### 5.1. If - else

Debe haber un espacio entre `if` y la condición. Se deben utilizar llaves siempre, incluso si el bloque tiene una sola línea. El `else` debe ir en la misma línea que la llave de cierre del `if`.

**Correcto**

```javascript
const ADULT_AGE = 18;

function checkAge(studentAge) {
    if (studentAge >= ADULT_AGE) {
        console.info("The student is an adult.");
    } else {
        console.info("The student is underage.");
    }
}
```

**Incorrecto**

```javascript
function checkAge(studentAge) {
    const adultAge = 18;
    if(studentAge >= adultAge)
        console.info("The student is an adult.");
    else
        console.info("The student is underage.");
}
```

### 5.2. If de una línea

**No se permite omitir las llaves en sentencias `if`**, ni siquiera cuando el cuerpo consta de una sola instrucción. Escribir un `if` sin llaves facilita errores silenciosos al agregar sentencias posteriores al bloque. Si se necesita devolver uno de dos valores en una sola línea, debe utilizarse un operador ternario simple (sección 5.5) en lugar de un `if` sin llaves.

**Correcto**

```javascript
const ADULT_AGE = 18;

function notifyAdultStatus(studentAge) {
    if (studentAge >= ADULT_AGE) {
        console.info("The student is an adult.");
    }
}
```

**Incorrecto**

```javascript
function notifyAdultStatus(studentAge) {
    if (studentAge >= 18) console.info("The student is an adult.");
}
```

### 5.3. Else if

La estructura `else if` debe ir en la misma línea que la llave de cierre del bloque anterior, seguida de un espacio antes de la condición.

**Correcto**

```javascript
const EXCELLENT_GRADE_THRESHOLD = 8;
const PASSING_GRADE_THRESHOLD = 6;

function checkGrade(grade) {
    if (grade >= EXCELLENT_GRADE_THRESHOLD) {
        return "Excellent!";
    } else if (grade >= PASSING_GRADE_THRESHOLD) {
        return "Good!";
    } else {
        return "You can do it better!";
    }
}
```

**Incorrecto**

```javascript
function checkGrade(grade) {
    if (grade >= 8) {
        return "Excellent!";
    }
    else if (grade >= 6) {
        return "Good!";
    }
    else {
        return "You can do it better!";
    }
}
```

### 5.4. Switch

Debe declararse en una nueva línea, con un espacio antes de la condición. Cada `case` debe indentarse un nivel respecto al `switch`. Siempre debe incluirse un caso `default`.

**Correcto**

```javascript
const MENU_OPTION_PLAY = 1;

function handleMenuSelection(option) {
    switch (option) {
        case MENU_OPTION_PLAY:
            console.info("Starting match search");
            break;
        default:
            console.info("Select a valid option");
            break;
    }
}
```

**Incorrecto**

```javascript
function handleMenuSelection(option) {
    switch(option) {
    case 1:
    console.info("Starting match search");
    break;
    default:
    console.info("Select a valid option");
    break;
    }
}
```

### 5.5. Operadores ternarios

El uso de operadores ternarios está permitido solo si se cumplen todas las condiciones siguientes:

- Únicamente existen dos valores posibles para asignar o retornar.
- Otra persona puede entender la lógica a la primera lectura.
- **No se permite la anidación de operadores ternarios** bajo ninguna circunstancia.

**Correcto**

```javascript
const ADULT_AGE = 18;
const FREE_ACCESS_FEE = 0;
const STANDARD_ACCESS_FEE = 10;

const isAdult = age >= ADULT_AGE;
const accessFee = isAdult ? FREE_ACCESS_FEE : STANDARD_ACCESS_FEE;
```

**Incorrecto**

```javascript
const triangleType =
    sideA === sideB && sideB === sideC
        ? "Equilateral"
        : sideA === sideC || sideB === sideC
        ? "Isosceles"
        : "Scalene";
```

### 5.6. While

Debe existir un espacio entre la palabra `while` y la condición. Siempre se deben usar llaves, incluso para bloques de una sola línea.

**Correcto**

```javascript
while (remainingAttempts > 0) {
    console.info(remainingAttempts);
    remainingAttempts--;
}
```

**Incorrecto**

```javascript
while(remainingAttempts > 0) console.info(remainingAttempts--);
```

### 5.7. Do-while

La llave de apertura debe ir en la misma línea que `do`. La palabra `while` debe ir en la misma línea que la llave de cierre, separada por un espacio de la condición.

**Correcto**

```javascript
const MAX_ATTEMPTS = 5;
let attemptNumber = 0;

do {
    console.info(attemptNumber);
    attemptNumber++;
} while (attemptNumber < MAX_ATTEMPTS);
```

**Incorrecto**

```javascript
let attemptNumber = 0;
do
{
    console.info(attemptNumber);
    attemptNumber++;
}
while (attemptNumber < 5);
```

### 5.8. For / for-of / for-in

- Debe haber un espacio entre `for` y la condición, y un espacio después de cada punto y coma. Se permite que la variable contadora de un `for` clásico sea una letra (`i`, `j`, `k`).
- Se prefiere `for...of` para iterar sobre arreglos e iterables cuando no se necesita el índice, y los métodos funcionales (sección 4.6) cuando se transforman o filtran colecciones.
- **Uso de `for...in`:** `for...in` recorre claves enumerables (incluidas propiedades heredadas del prototipo), por lo que **no debe usarse sobre arreglos**. Para recorrer claves y valores de un objeto plano, se debe preferir `Object.keys()` o `Object.entries()` combinados con `for...of`.

**Correcto**

```javascript
const MAX_COUNT = 20;
const EVEN_DIVISOR = 2;
let evenCounter = 0;

for (let i = 1; i <= MAX_COUNT; i++) {
    if (i % EVEN_DIVISOR === 0) {
        evenCounter++;
    }
}

for (const player of activePlayers) {
    console.info(player.displayName);
}

for (const [settingKey, settingValue] of Object.entries(userSettings)) {
    console.info(settingKey, settingValue);
}
```

**Incorrecto**

```javascript
let evenCounter = 0;
for(let i=1;i<=20;i++){
    if(i%2===0){evenCounter++;}
}

// Incorrect: for...in iterates array indices as strings and includes inherited keys
for (const index in activePlayers) {
    console.info(activePlayers[index]);
}
```

---

## 6. Manejo de excepciones

Los errores se propagan cuando ocurren en una capa inferior (repositorios, utilidades de acceso a datos) y se capturan en la capa que tiene suficiente contexto para decidir qué responder al cliente (normalmente, el router en Express o el middleware global de errores).

Todos los errores inesperados del servidor deben registrarse con `errorLogger` o `console.error`, sin incluir datos sensibles. Si un error impide completar una petición, se responde al cliente con un código de estado HTTP adecuado y un mensaje claro, sin exponer información interna ni la traza de pila (*stack trace*).

Se evita capturar `Error` genérico salvo como último recurso en el nivel más externo (por ejemplo, en el middleware global de errores); primero deben manejarse los errores específicos y conocidos del dominio.

### 6.1. Bloques try-catch

Dentro del bloque `try` debe ubicarse preferiblemente solo el código capaz de lanzar una excepción. La variable del bloque `catch` debe llamarse `error` o `err` de forma consistente. Las llaves de `try` y `catch` van en la misma línea de su declaración (sección 3.4).

**Correcto**

```javascript
try {
    const user = await userRepository.findById(userId);
    return user;
} catch (error) {
    console.error("userService.getUserProfile", error);
    throw new NotFoundError("User not found");
}
```

**Incorrecto**

```javascript
try {
    const user = await userRepository.findById(userId);
    return user;
}
catch (error) {
    console.log(error.message);
}
```

### 6.2. Manejo de errores en código asíncrono

En **Express 5** (versión usada en *Let's Play*), las promesas rechazadas devueltas por controladores `async` se propagan automáticamente al middleware centralizado de errores. No obstante, se mantiene obligatorio usar `try/catch` explícito en dos situaciones:

1. Cuando el router debe traducir errores específicos del dominio o de Prisma (por ejemplo, violaciones de unicidad o restricciones `CHECK`) en códigos HTTP controlados (`400`, `403`, `404`, `409`) antes de delegar errores inesperados con `next(error)`.
2. En código asíncrono fuera del ciclo de rutas HTTP de Express (como eventos WebSocket en `messageHub.js` o tareas periódicas con `setInterval`), donde una promesa rechazada sin capturar dispara `unhandledRejection`.

**Correcto**

```javascript
router.get("/users/:id", async (req, res, next) => {
    try {
        const user = await userService.getUserProfile(req.params.id);
        res.json(user);
    } catch (error) {
        if (error.code === "USER_NOT_FOUND") {
            res.status(HTTP_NOT_FOUND).json({ error: "User not found" });
            return;
        }
        next(error);
    }
});
```

**Incorrecto (callback asíncrono fuera de Express sin captura)**

```javascript
setInterval(async () => {
    await cleanupOrphanUploads(prisma, uploadsDir);
}, CLEANUP_INTERVAL_MS);
```

#### 6.2.1. Razonamiento

Aunque Express 5 evita que una ruta `async` quede colgada ante rechazos no capturados, sin `try/catch` en la capa de rutas los errores conocidos de negocio terminan respondiendo `500 Internal Server Error` en lugar del código semántico apropiado, y en tareas periódicas o WebSockets una excepción sin manejo provoca `unhandledRejection` en el proceso de Node.js.

### 6.3. Middleware de manejo de errores en Express

El proyecto cuenta con un único middleware centralizado de manejo de errores al final de `createApp()` en `apps/backend/src/app.js`, que recibe los errores propagados y responde al cliente con un mensaje seguro y el código de estado adecuado.

**Correcto**

```javascript
const DEFAULT_ERROR_STATUS = 500;

function errorHandler(err, req, res, _next) {
    console.error(err);

    const statusCode = err.statusCode || DEFAULT_ERROR_STATUS;
    res.status(statusCode).json({
        message: err.isOperational ? err.message : "Unexpected error"
    });
}

app.use(errorHandler);
```

**Incorrecto**

```javascript
app.use((err, req, res, next) => {
    res.status(500).send(err.stack);
});
```

#### 6.3.1. Razonamiento

Enviar `err.stack` directamente al cliente expone detalles internos del servidor (rutas de archivos, dependencias, estructura del código) que pueden facilitar un ataque.

### 6.4. Registro de errores

Los errores se registran mediante `errorLogger` (archivo NDJSON rotativo en producción) o `console.error`, y los eventos operativos con `console.info`. `console.log` queda reservado únicamente para depuración temporal y no debe permanecer en commits finales. Nunca se registran contraseñas, tokens de sesión ni datos personales sensibles.

**Correcto**

```javascript
const DEFAULT_PORT = 3001;
const serverPort = Number(process.env.PORT) || DEFAULT_PORT;

console.info("Server started", { port: serverPort });

try {
    await db.connect();
} catch (error) {
    console.error("Database connection failed", error);
}
```

**Incorrecto**

```javascript
console.log("server started");

try {
    await db.connect();
} catch (error) {
    console.log(error);
}
```

---

## 7. Comentarios

En general, los comentarios no deben explicar **qué** hace el código (eso debe deducirse de la estructura y de nombres bien elegidos), sino **por qué** se escribió así cuando la decisión no sea evidente.

### 7.1. Comentarios de línea única

Se escriben con `//` en la línea inmediatamente anterior al código que justifican, nunca al final de la misma línea (salvo anotaciones muy breves para linters o herramientas).

**Correcto**

```javascript
// Sequential dispatch prevents saturating the WebSocket hub during burst updates
for (const player of onlinePlayers) {
    notifyPlayerStatus(player);
}
```

**Incorrecto**

```javascript
function calc(l) { // this calculates stuff
}
```

### 7.2. Comentarios de bloque

Se usan con moderación únicamente para documentar una implementación poco común ya probada —por ejemplo, una desviación de un patrón estándar o una optimización que sacrifica legibilidad—, explicando por qué se descartó la alternativa habitual.

Se escriben con `/* */`, abriendo el comentario, colocando el texto en líneas internas y cerrándolo en la línea siguiente al final del mensaje.

**Correcto**

```javascript
/*
    shuffleDeck uses Fisher-Yates instead of sort(() => Math.random() - 0.5)
    because the sort-based shuffle produces a biased distribution.
*/
function shuffleDeck(cards) {
    // ...
}
```

**Incorrecto**

```javascript
/* This function doesn't work well */

/*
    This function is for...
*/
```

### 7.3. Comentarios JSDoc (documentación de API)

Las funciones públicas de servicios, repositorios, utilidades compartidas y hooks personalizados deben documentarse con **JSDoc**. Las etiquetas principales son:

- `@param` — Explica cada parámetro, incluyendo su tipo.
- `@returns` — Describe qué devuelve la función.
- `@throws` — Describe qué excepción puede lanzar y bajo qué circunstancias.
- `@example` — Muestra un ejemplo de uso.

#### 7.3.1. Ejemplo

```javascript
const MIN_HEALTH_POINTS = 0;

/**
 * Calculates the remaining health points after an attack.
 *
 * @param {number} currentHp - The current health points of the player.
 * @param {number} dealtDamage - The amount of damage received.
 * @returns {number} The remaining health points, never below MIN_HEALTH_POINTS.
 * @throws {RangeError} If dealtDamage is negative.
 * @example
 * const remainingHp = calculateRemainingHealth(100, 30); // 70
 */
function calculateRemainingHealth(currentHp, dealtDamage) {
    if (dealtDamage < MIN_HEALTH_POINTS) {
        throw new RangeError("dealtDamage can't be negative");
    }
    return Math.max(currentHp - dealtDamage, MIN_HEALTH_POINTS);
}
```

---

## 8. Pruebas

Las pruebas del backend se escriben con el test runner nativo de Node.js (`node:test`), con `node:assert/strict` para las aserciones, y se ejecutan con `npm test`. No se añaden frameworks de pruebas externos sin aprobación del equipo. Deben abarcar los siguientes casos cuando apliquen:

1. Caso ideal (*happy path*).
2. Entradas límite.
3. Entradas inválidas.
4. Comportamiento con datos duplicados.
5. Efectos colaterales.
6. Excepciones o errores lanzados.
7. Comprobación del valor de retorno.

Se recomienda contar con **una aserción principal por prueba** (se permiten aserciones auxiliares solo cuando son necesarias para validar el mismo comportamiento).

### 8.1. Casos a cubrir

Al escribir pruebas para un endpoint de Express, además de los casos anteriores se debe verificar explícitamente el **código de estado HTTP** retornado y la forma del cuerpo de la respuesta.

### 8.2. Nombrado de pruebas

El nombre de una prueba (dentro de un bloque `it`/`test`) debe describir en lenguaje natural el comportamiento esperado y el escenario bajo el cual ocurre, siguiendo el patrón: *"should [comportamiento esperado] when [escenario]"*.

**Correcto**

```javascript
describe("loginUser", () => {
    it("should return a session cookie when credentials are valid", async () => {
        // ...
    });

    it("should reject with UnauthorizedError when the password is wrong", async () => {
        // ...
    });
});
```

**Incorrecto**

```javascript
describe("loginUser", () => {
    it("test1", async () => {
        // ...
    });

    it("works", async () => {
        // ...
    });
});
```

---

## 9. Control de versiones

El control de versiones permite mantener un historial organizado de los cambios del proyecto, trabajar en paralelo y revisar las modificaciones antes de incorporarlas a la rama principal. Es obligatorio seguir las siguientes reglas.

### 9.1. Sistema de control de versiones

Se usa **Git** como sistema de control de versiones, y todos los cambios relevantes deben registrarse mediante *commits* claros que documenten la evolución del proyecto.

### 9.2. Repositorio

*Let's Play* se gestiona en un **monorepo único** compartido por todos los integrantes. El repositorio debe contener únicamente el código, esquema, documentación y configuración reproducibles del proyecto, excluyendo dependencias instaladas, artefactos generados o credenciales (`node_modules/`, `dist/`, `.env`, respaldos locales).

**Correcto**

```text
DSW-LetsPlay/
  ├── apps/
  │   ├── frontend/
  │   └── backend/
  ├── database/
  ├── deploy/
  ├── docs/
  ├── docker-compose.yml
  ├── .env.example
  └── .gitignore
```

**Incorrecto**

```text
DSW-LetsPlay/
  ├── apps/
  ├── node_modules/
  ├── build-final.zip
  ├── backup/
  ├── .env
  └── cosas/
```

#### 9.2.1. Razonamiento

El ejemplo incorrecto mezcla archivos fuente con dependencias instaladas, archivos comprimidos, respaldos y credenciales (`.env`), que nunca deben versionarse.

### 9.3. Estructura de ramas

Se establece la siguiente estructura de ramas:

```text
main
│
├── feat/* (o feature/*)
├── refactor/*
├── fix/*
├── docs/*
├── exp/*
└── hotfix/*
```

Donde:

- `main`: versión estable e integrada del proyecto.
- `feat/` (o `feature/`): desarrollo de nuevas funcionalidades.
- `refactor/`: reestructuración interna del código sin alterar su comportamiento externo.
- `fix/`: corrección de defectos detectados en desarrollo o pruebas.
- `docs/`: creación o actualización de documentación técnica.
- `exp/`: pruebas exploratorias o prototipos experimentales.
- `hotfix/`: correcciones urgentes sobre una versión estable o desplegada.

**Correcto**

```text
feat/social-notifications
feature/post-comments
refactor/auth-middleware
fix/profile-image-upload
docs/standardize-architecture
hotfix/login-500-error
```

**Incorrecto**

```text
nuevas-cosas
test
mi-rama
cambios2
```

### 9.4. Commits

Cada commit debe iniciar con uno de los siguientes prefijos, siguiendo *Conventional Commits* (Conventional Commits, 2026):

- `feat:` nueva funcionalidad.
- `fix:` corrección de un defecto.
- `refactor:` refactorización sin cambio funcional.
- `conflicts:` resolución de conflictos entre ramas.
- `config:` cambios en archivos de configuración o despliegue.
- `docs:` actualización de documentación.
- `test:` adición o modificación de pruebas.

El prefijo debe ir acompañado de un mensaje breve y descriptivo en inglés que permita comprender el cambio sin inspeccionar de inmediato el diff.

**Correcto**

```bash
git commit -m "feat: add friend request endpoint"
git commit -m "fix: profile image not updating after upload"
git commit -m "refactor: extract session validation middleware"
git commit -m "test: add tests for login error cases"
```

**Incorrecto**

```bash
git commit -m "changes"
git commit -m "feat"
git commit -m "asdasd"
```

### 9.5. Pull Requests

Los cambios destinados a incorporarse a la rama principal deben integrarse mediante un *Pull Request*, nunca modificando `main` directamente. Un Pull Request permite revisar cambios, ejecutar pruebas y detectar defectos antes de fusionar.

**Correcto**

```text
feat/friend-requests
        │
        ▼
  Pull Request
        │
     Revisión
        │
        ▼
      main
```

**Incorrecto**

```bash
git switch main
git add .
git commit -m "add friend requests"
git push
```

### 9.6. Resolución de conflictos

Cuando existan cambios incompatibles que generen conflictos entre ramas, estos deben resolverse antes del *merge*. El desarrollador responsable debe revisar manualmente las diferencias, conservar la implementación correcta y verificar ejecutando las pruebas (`npm test` y `npm run build`) que el proyecto continúe funcionando correctamente.

---

## 10. Bibliografía

- Airbnb. (2026). *JavaScript Style Guide*. GitHub. https://github.com/airbnb/javascript
- Airbnb. (2026). *React/JSX Style Guide*. GitHub. https://github.com/airbnb/javascript/tree/master/react
- MDN Web Docs. (2026). *JavaScript guide*. Mozilla. https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide
- React. (2026). *Rules of Hooks*. React Documentation. https://react.dev/reference/rules/rules-of-hooks
- React. (2026). *Your First Component*. React Documentation. https://react.dev/learn/your-first-component
- Express.js. (2026). *Error handling*. Express Documentation. https://expressjs.com/en/guide/error-handling.html
- TypeScript. (2026). *TypeScript Handbook: Interfaces*. https://www.typescriptlang.org/docs/handbook/2/objects.html
- JSDoc. (2026). *JSDoc Documentation*. https://jsdoc.app/
- Node.js. (2026). *Test runner*. Node.js Documentation. https://nodejs.org/api/test.html
- Chacon, S., & Straub, B. (2014). *Pro Git* (2nd ed.). Apress. https://git-scm.com/book/en/v2/
- Conventional Commits. (2026). *Conventional Commits 1.0.0*. https://www.conventionalcommits.org/en/v1.0.0/
- GitHub. (2026). *About pull requests*. GitHub Docs. https://docs.github.com/en/pull-requests/get-started/about-pull-requests
