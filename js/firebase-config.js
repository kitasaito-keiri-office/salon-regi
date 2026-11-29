/* Firebase の設定（Firebase の画面の「ウェブアプリ」に出る firebaseConfig をそのまま入れる）。
   この中身は秘密の鍵ではなく、データは Firestore のルールとログインで守る。
   空（null）のあいだは、連携せずに iPad の中だけで動く。 */
window.FIREBASE_CONFIG = null;
/* お店ごとの置き場所の名前（同じ Firebase で、ほかのお客様のお店とも分けられるように） */
window.SHOP_ID = 'veronica';
