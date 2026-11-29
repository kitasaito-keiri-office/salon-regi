/* Firebase の設定（Firebase の画面の「ウェブアプリ」に出る firebaseConfig をそのまま入れる）。
   この中身は秘密の鍵ではなく、データは Firestore のルールとログインで守る。
   空（null）のあいだは、連携せずに iPad の中だけで動く。 */
window.FIREBASE_CONFIG = {
  apiKey: 'AIzaSyCjoM0kaoFJwUP6RVReiF2MgX01TYH22Vw',
  authDomain: 'salon-regi.firebaseapp.com',
  projectId: 'salon-regi',
  storageBucket: 'salon-regi.firebasestorage.app',
  messagingSenderId: '330574745879',
  appId: '1:330574745879:web:ffc8c527d9011edba3e752'
};
/* お店ごとの置き場所の名前（同じ Firebase で、ほかのお客様のお店とも分けられるように） */
window.SHOP_ID = 'veronica';
