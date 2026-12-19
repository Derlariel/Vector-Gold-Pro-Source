#property strict
#property version "1.10"
#property description "Vector Gold • DEMO feed only • no trading permissions required"
// Attach to a gold chart in a demo terminal. No network or trading functions.
const string DIR="VectorFree\\";
string session;
long lastHistory=0;
int lastOffset=0;

bool Allowed(){
   string symbol=_Symbol;
   StringToUpper(symbol);
   return (StringFind(symbol,"XAUUSD")>=0 || StringFind(symbol,"GOLD")>=0)
      && SymbolInfoString(_Symbol,SYMBOL_CURRENCY_PROFIT)=="USD"
      && AccountInfoInteger(ACCOUNT_TRADE_MODE)==ACCOUNT_TRADE_MODE_DEMO
      && TerminalInfoInteger(TERMINAL_CONNECTED)!=0
      && !MQLInfoInteger(MQL_TESTER);
}
bool Publish(const string name, const string content){
   string tmp=DIR+session+"-"+name+".tmp";
   int h=FileOpen(tmp,FILE_WRITE|FILE_TXT|FILE_ANSI|FILE_COMMON,0,CP_UTF8);
   if(h==INVALID_HANDLE)return false;
   uint wrote=FileWriteString(h,content);
   FileClose(h);
   if(wrote==0)return false;
   return FileMove(tmp,FILE_COMMON,DIR+name,FILE_COMMON|FILE_REWRITE);
}
bool Bars(const int offset){
   MqlRates rates[];
   int n=CopyRates(_Symbol,PERIOD_M1,0,7200,rates);
   if(n<100)return false;
   string csv=session+";"+_Symbol+"\n";
   for(int i=0;i<n;i++){
      datetime utc=rates[i].time-offset;
      csv+=StringFormat("%I64d;%.6f;%.6f;%.6f;%.6f\n",(long)utc,rates[i].open,rates[i].high,rates[i].low,rates[i].close);
   }
   return Publish("minute.csv",csv);
}
int OnInit(){
   if(!Allowed()){
      Alert("Vector Feed requires a connected demo account and a USD gold chart (XAUUSD or GOLD).");
      return INIT_FAILED;
   }
   session=IntegerToString(ChartID())+"_"+IntegerToString(GetTickCount64());
   if(!EventSetTimer(1))return INIT_FAILED;
   Print("Vector demo feed: ",_Symbol," • read only");
   return INIT_SUCCEEDED;
}
void OnDeinit(const int reason){
   EventKillTimer();
   Comment("");
}
// A single local diagnostic request carries only session, symbol, bar, period and SL distance.
// This EA has no order submission functions. Both directions use the broker's minimum lot.
string Diagnostics(const MqlTick &tick,const datetime utc){
   double minLot=SymbolInfoDouble(_Symbol,SYMBOL_VOLUME_MIN);
   double maxLot=SymbolInfoDouble(_Symbol,SYMBOL_VOLUME_MAX);
   double step=SymbolInfoDouble(_Symbol,SYMBOL_VOLUME_STEP);
   double tickSize=SymbolInfoDouble(_Symbol,SYMBOL_TRADE_TICK_SIZE);
   double stopDist=SymbolInfoInteger(_Symbol,SYMBOL_TRADE_STOPS_LEVEL)*_Point;
   double buy=0,sell=0,buyPL=0,sellPL=0;
   bool margins=minLot>0 && OrderCalcMargin(ORDER_TYPE_BUY,_Symbol,minLot,tick.ask,buy)
                         && OrderCalcMargin(ORDER_TYPE_SELL,_Symbol,minLot,tick.bid,sell);
   long bar=0,period=0,gap=0;
   bool priced=false;
   int f=FileOpen(DIR+"check.csv",FILE_READ|FILE_TXT|FILE_ANSI|FILE_COMMON|FILE_SHARE_READ,0,CP_UTF8);
   if(f!=INVALID_HANDLE){
      string fields[];
      string line=FileReadString(f);
      FileClose(f);
      if(StringSplit(line,';',fields)==5 && fields[0]==session && fields[1]==_Symbol){
         bar=StringToInteger(fields[2]);
         period=StringToInteger(fields[3]);
         gap=StringToInteger(fields[4]);
         double delta=gap/100.0;
         if((period==1 || period==5 || period==15) && bar>0 && utc>=bar && utc-bar<period*60
            && gap>0 && gap<100000000 && delta>tick.ask-tick.bid && tick.ask>delta && tickSize>0){
            double slBuy=NormalizeDouble(MathFloor((tick.ask-delta)/tickSize+1e-8)*tickSize,_Digits);
            double slSell=NormalizeDouble(MathCeil((tick.bid+delta)/tickSize-1e-8)*tickSize,_Digits);
            priced=slBuy>0 && tick.bid-slBuy>=stopDist && slSell-tick.ask>=stopDist
              && OrderCalcProfit(ORDER_TYPE_BUY,_Symbol,minLot,tick.ask,slBuy,buyPL)
              && OrderCalcProfit(ORDER_TYPE_SELL,_Symbol,minLot,tick.bid,slSell,sellPL)
              && buyPL<0 && sellPL<0;
         }
      }
   }
   return StringFormat(";V2;%s;%.8f;%.8f;%.8f;%.8f;%.8f;%.8f;%.8f;%I64d;%I64d;%I64d;%.8f;%.8f",
      AccountInfoString(ACCOUNT_CURRENCY),minLot,maxLot,step,tickSize,stopDist,
      margins?buy:0.0,margins?sell:0.0,priced?bar:0,priced?period:0,priced?gap:0,
      priced?-buyPL:0.0,priced?-sellPL:0.0);
}
void OnTimer(){
   if(!Allowed()){
      Comment("Vector | feed paused: demo account and connection required");
      return;
   }
   MqlTick tick;
   if(!SymbolInfoTick(_Symbol,tick)||tick.bid<=0||tick.ask<tick.bid)return;
   datetime utc=TimeGMT();
   int offset=(int)MathRound((double)(TimeTradeServer()-utc)/900.0)*900;
   if(MathAbs(offset)>14*3600)return;
   if((long)utc-lastHistory>=60||lastOffset!=offset){
      if(!Bars(offset)){Comment("Vector | waiting for M1 history");return;}
      lastHistory=(long)utc;
      lastOffset=offset;
   }
   if(!Allowed())return;
   string row=StringFormat("DEMO;%s;%s;%I64d;%I64d;%.6f;%.6f;%.4f;%I64d",session,_Symbol,(long)utc,tick.time_msc-(long)offset*1000,tick.bid,tick.ask,SymbolInfoDouble(_Symbol,SYMBOL_TRADE_CONTRACT_SIZE),AccountInfoInteger(ACCOUNT_LEVERAGE));
   row+=Diagnostics(tick,utc);
   if(!Allowed())return;
   bool ok=Publish("quote.csv",row);
   Comment(ok?"Vector | DEMO DATA ONLY | "+_Symbol:"Vector | cannot update local quote");
}
